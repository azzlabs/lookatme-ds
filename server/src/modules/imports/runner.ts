import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_LANGUAGE,
  FINISHED_IMPORT_STATUSES,
  formatSlideName,
  LOCALES,
  parsePageRanges,
  stripExtension,
  TranslatableError,
  type ImportErrorItem,
  type ImportStatus,
} from '@lookatme/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import sharp from 'sharp';
import type { Config } from '../../config.js';
import type { Db } from '../../db/index.js';
import { channels, imports, tags } from '../../db/schema.js';
import { addSlidesToChannel, insertSlideAt } from '../channels/service.js';
import { AppError } from '../../lib/errors.js';
import { detectMediaType, removeQuietly } from '../../lib/files.js';
import { getTimezone } from '../../lib/settings.js';
import type { AdminHub } from '../../realtime/adminHub.js';
import { ingestFile } from '../media/service.js';
import { insertSlide } from '../slides/service.js';
import {
  getImport,
  importDir,
  originalNameOf,
  removeImportDir,
  type ImportRow,
} from './service.js';
import { PdfRenderer } from './pdfRenderer.js';

interface RunnerDeps {
  db: Db;
  config: Config;
  realtime: AdminHub;
  log: FastifyBaseLogger;
}

/** Error that makes the whole import fail (not the single item). */
class FatalImportError extends TranslatableError {}

/** Error as stored in `imports.errors`: a translation key with parameters when possible. */
function storedError(err: unknown): Pick<ImportErrorItem, 'message' | 'params'> {
  if (err instanceof AppError || err instanceof TranslatableError) {
    return err.params ? { message: err.key, params: err.params } : { message: err.key };
  }
  return { message: err instanceof Error ? err.message : String(err) };
}

/**
 * Import queue: one at a time, item by item.
 * The state is in the database, so after a restart it resumes from the first unprocessed item.
 */
export class ImportRunner {
  private readonly queue: number[] = [];
  private readonly cancelRequested = new Set<number>();
  private running: Promise<void> | null = null;
  private stopped = false;

  constructor(private readonly deps: RunnerDeps) {}

  enqueue(id: number): void {
    if (!this.queue.includes(id)) this.queue.push(id);
    this.kick();
  }

  requestCancel(id: number): void {
    this.cancelRequested.add(id);
  }

  /** Resumes imports left queued or interrupted by a restart. */
  resumePending(): void {
    const rows = this.deps.db
      .select({ id: imports.id })
      .from(imports)
      .where(inArray(imports.status, ['queued', 'processing']))
      .orderBy(imports.id)
      .all();
    for (const r of rows) this.enqueue(r.id);
  }

  /** Waits for the processing in progress to finish (tests and server shutdown). */
  async idle(): Promise<void> {
    while (this.running) await this.running;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    await this.idle();
  }

  private kick(): void {
    if (this.running || this.stopped) return;
    this.running = (async () => {
      while (this.queue.length && !this.stopped) {
        const id = this.queue.shift()!;
        try {
          await this.process(id);
        } catch (err) {
          this.deps.log.error({ err, importId: id }, 'Import failed');
        }
      }
    })().finally(() => {
      this.running = null;
      if (this.queue.length && !this.stopped) this.kick();
    });
  }

  private update(id: number, patch: Partial<typeof imports.$inferInsert>): ImportRow {
    return this.deps.db.update(imports).set(patch).where(eq(imports.id, id)).returning().get()!;
  }

  private emit(row: ImportRow): void {
    this.deps.realtime.broadcast({
      type: 'import:progress',
      importId: row.id,
      status: row.status,
      totalItems: row.totalItems,
      processedItems: row.processedItems,
      failedItems: row.failedItems,
    });
  }

  private async process(id: number): Promise<void> {
    const { db, config } = this.deps;
    let row = getImport(db, id);
    if (row.status !== 'queued' && row.status !== 'processing') return;
    row = this.update(id, { status: 'processing', startedAt: row.startedAt ?? Date.now() });
    this.emit(row);

    const errors: ImportErrorItem[] = [...row.errors];
    let status: ImportStatus;
    try {
      if (row.kind === 'images') await this.processImages(row, errors);
      else await this.processPdf(row, errors);
      row = getImport(db, id);
      if (this.cancelRequested.has(id)) status = 'cancelled';
      else if (row.failedItems === 0) status = 'completed';
      else status = row.processedItems > 0 ? 'completed_with_errors' : 'failed';
    } catch (err) {
      errors.push({ item: row.name, ...storedError(err) });
      status = 'failed';
    }

    this.cancelRequested.delete(id);
    row = this.update(id, { status, errors, finishedAt: Date.now() });
    await removeImportDir(config, id);
    this.emit(row);
    this.notifyFinished(row);
  }

  private notifyFinished(row: ImportRow): void {
    const { realtime } = this.deps;
    realtime.dataChanged('slides');
    realtime.dataChanged('media');
    realtime.dataChanged('tags');
    realtime.dataChanged('imports');
    if (row.options.channelId) realtime.dataChanged('channels', [row.options.channelId]);
    const level =
      row.status === 'completed' ? 'success' : row.status === 'failed' ? 'danger' : 'warning';
    const params = { name: row.name, count: row.processedItems, errors: row.failedItems };
    const key =
      row.status === 'cancelled'
        ? 'notifications.importCancelled'
        : row.status === 'failed'
          ? 'notifications.importFailed'
          : row.failedItems
            ? 'notifications.importCompletedWithErrors'
            : 'notifications.importCompleted';
    realtime.broadcast({
      type: 'notification',
      level,
      message: { key, params },
      link: `/admin/imports/${row.id}`,
    });
  }

  /** Tags to assign: the import's one + the extra ones that still exist. */
  private tagIds(row: ImportRow): number[] {
    const wanted = [row.tagId, ...row.options.extraTagIds].filter((x): x is number => x !== null);
    if (!wanted.length) return [];
    return this.deps.db
      .select({ id: tags.id })
      .from(tags)
      .where(inArray(tags.id, wanted))
      .all()
      .map((t) => t.id);
  }

  private dateLabel(): string {
    // dd/mm/yyyy in every supported language.
    return new Intl.DateTimeFormat(LOCALES[DEFAULT_LANGUAGE], {
      timeZone: getTimezone(this.deps.db),
    }).format(Date.now());
  }

  /** Creates media + slide for a file; updates the counters. */
  private async addItem(
    row: ImportRow,
    file: string,
    originalName: string,
    index: number,
    errors: ImportErrorItem[],
    extra: { page?: number } = {},
  ): Promise<void> {
    const { db, config } = this.deps;
    const label = extra.page ? { item: '', page: extra.page } : { item: originalName };
    try {
      const type = await detectMediaType(file);
      if (type?.kind !== 'image') {
        await removeQuietly(file);
        throw new TranslatableError('imports.errors.notAnImage');
      }
      const { row: m } = await ingestFile(db, config, file, originalName, {
        userId: row.createdBy,
        importId: row.id,
      });
      const o = row.options;
      const done = getImport(db, row.id).processedItems;
      db.transaction((tx) => {
        const slide = insertSlide(tx, {
          name: formatSlideName(o.slideNamePattern, {
            name: row.name,
            filename: stripExtension(originalName),
            page: extra.page,
            index,
            date: this.dateLabel(),
          }),
          content: {
            type: 'image',
            config: { mediaId: m.id, fit: o.fit, background: o.background, position: 'center' },
          },
          defaultDurationMs: o.durationMs,
          tagIds: this.tagIds(row),
          userId: row.createdBy,
          importId: row.id,
        });
        // Added to the chosen channel (if it still exists), in import order.
        if (
          o.channelId &&
          tx.select({ id: channels.id }).from(channels).where(eq(channels.id, o.channelId)).get()
        ) {
          if (o.channelPosition === 'start') insertSlideAt(tx, o.channelId, slide.id, done);
          else addSlidesToChannel(tx, o.channelId, [slide.id], 'end');
        }
      });
      const updated = getImport(db, row.id);
      this.emit(this.update(row.id, { processedItems: updated.processedItems + 1 }));
    } catch (err) {
      errors.push({ ...label, ...storedError(err) });
      const updated = getImport(db, row.id);
      this.emit(this.update(row.id, { failedItems: updated.failedItems + 1, errors }));
    }
  }

  private async processImages(row: ImportRow, errors: ImportErrorItem[]): Promise<void> {
    const dir = importDir(this.deps.config, row.id);
    const files = row.fileOrder ?? [];
    const start = row.processedItems + row.failedItems;
    for (let i = start; i < files.length; i++) {
      if (this.cancelRequested.has(row.id) || this.stopped) return;
      const stored = files[i]!;
      const file = path.join(dir, stored);
      if (!existsSync(file)) {
        errors.push({ item: originalNameOf(stored), message: 'imports.errors.fileNotFound' });
        const updated = getImport(this.deps.db, row.id);
        this.emit(this.update(row.id, { failedItems: updated.failedItems + 1, errors }));
        continue;
      }
      await this.addItem(row, file, originalNameOf(stored), i + 1, errors);
    }
  }

  private async processPdf(row: ImportRow, errors: ImportErrorItem[]): Promise<void> {
    const { config } = this.deps;
    const dir = importDir(config, row.id);
    const [pdfName] = existsSync(dir) ? await readdir(dir) : [];
    if (!pdfName) throw new FatalImportError('imports.errors.pdfNotFound');
    const pdfOpts = row.options.pdf ?? {
      pages: '',
      targetWidth: 1920,
      targetHeight: 1080,
      quality: 'standard' as const,
    };
    const factor = pdfOpts.quality === 'high' ? 2 : 1;

    const renderer = new PdfRenderer();
    try {
      const numPages = await renderer.open(path.join(dir, pdfName));
      if (numPages > config.importMaxPdfPages) {
        throw new FatalImportError('imports.errors.tooManyPages', {
          count: numPages,
          max: config.importMaxPdfPages,
        });
      }
      const pages = parsePageRanges(pdfOpts.pages, numPages);
      row = this.update(row.id, { totalItems: pages.length });
      this.emit(row);

      const start = row.processedItems + row.failedItems;
      for (let i = start; i < pages.length; i++) {
        if (this.cancelRequested.has(row.id) || this.stopped) return;
        const page = pages[i]!;
        const tmp = path.join(config.tmpDir, `pdf-${randomUUID()}.webp`);
        try {
          const png = await renderer.render(
            page,
            pdfOpts.targetWidth * factor,
            pdfOpts.targetHeight * factor,
          );
          await sharp(png).webp({ quality: 90 }).toFile(tmp);
        } catch (err) {
          await removeQuietly(tmp);
          errors.push({ item: '', page, ...storedError(err) });
          const updated = getImport(this.deps.db, row.id);
          this.emit(this.update(row.id, { failedItems: updated.failedItems + 1, errors }));
          continue;
        }
        await this.addItem(row, tmp, `${row.name} — p. ${page}.webp`, i + 1, errors, { page });
      }
    } finally {
      await renderer.close();
    }
  }
}

export const isFinished = (s: ImportStatus) => FINISHED_IMPORT_STATUSES.includes(s);
