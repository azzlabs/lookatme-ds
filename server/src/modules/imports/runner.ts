import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  FINISHED_IMPORT_STATUSES,
  formatSlideName,
  IMPORT_STATUS_LABELS,
  parsePageRanges,
  stripExtension,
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

/** Errore che fa fallire l'intera importazione (non il singolo elemento). */
class FatalImportError extends Error {}

/**
 * Coda delle importazioni: una alla volta, elemento per elemento.
 * Lo stato è nel database, quindi dopo un riavvio si riprende dal primo elemento non elaborato.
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

  /** Riprende le importazioni rimaste in coda o interrotte da un riavvio. */
  resumePending(): void {
    const rows = this.deps.db
      .select({ id: imports.id })
      .from(imports)
      .where(inArray(imports.status, ['queued', 'processing']))
      .orderBy(imports.id)
      .all();
    for (const r of rows) this.enqueue(r.id);
  }

  /** Attende la fine dell'elaborazione in corso (test e arresto del server). */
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
          this.deps.log.error({ err, importId: id }, 'Importazione fallita');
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
      errors.push({
        item: row.name,
        message: err instanceof Error ? err.message : String(err),
      });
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
    const detail =
      row.status === 'cancelled' || row.status === 'failed'
        ? IMPORT_STATUS_LABELS[row.status].toLowerCase()
        : `${row.processedItems} slide create${row.failedItems ? `, ${row.failedItems} errori` : ''}`;
    realtime.broadcast({
      type: 'notification',
      level,
      message: `Importazione "${row.name}": ${detail}`,
      link: `/admin/imports/${row.id}`,
    });
  }

  /** Tag da assegnare: quello dell'importazione + gli extra ancora esistenti. */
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
    return new Intl.DateTimeFormat('it-IT', { timeZone: getTimezone(this.deps.db) }).format(
      Date.now(),
    );
  }

  /** Crea media + slide per un file; aggiorna i contatori. */
  private async addItem(
    row: ImportRow,
    file: string,
    originalName: string,
    index: number,
    errors: ImportErrorItem[],
    extra: { page?: number } = {},
  ): Promise<void> {
    const { db, config } = this.deps;
    const label = extra.page ? `Pagina ${extra.page}` : originalName;
    try {
      const type = await detectMediaType(file);
      if (type?.kind !== 'image') {
        await removeQuietly(file);
        throw new Error("Il file non è un'immagine supportata");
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
        // Aggiunta al canale scelto (se esiste ancora), nell'ordine dell'importazione.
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
      errors.push({ item: label, message: err instanceof Error ? err.message : String(err) });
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
        errors.push({ item: originalNameOf(stored), message: 'File non trovato' });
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
    if (!pdfName) throw new FatalImportError('File PDF non trovato');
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
        throw new FatalImportError(
          `Il PDF ha ${numPages} pagine: il massimo consentito è ${config.importMaxPdfPages}`,
        );
      }
      let pages: number[];
      try {
        pages = parsePageRanges(pdfOpts.pages, numPages);
      } catch (err) {
        throw new FatalImportError((err as Error).message);
      }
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
          errors.push({ item: `Pagina ${page}`, message: (err as Error).message });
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
