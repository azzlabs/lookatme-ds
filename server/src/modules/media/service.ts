import { randomUUID } from 'node:crypto';
import { stat } from 'node:fs/promises';
import path from 'node:path';
import {
  MEDIA_MIME_TYPES,
  mediaListQuerySchema,
  zonedDayStart,
  type MediaDetailDto,
  type MediaDto,
  type MediaListQuery,
  type RenderMediaDto,
} from '@lookatme/shared';
import { and, count, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { Config } from '../../config.js';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { media, slideMedia, slides } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import {
  detectMediaType,
  imageInfo,
  moveFile,
  removeQuietly,
  sha256File,
  videoInfo,
  writeImageThumb,
  writeVideoThumb,
} from '../../lib/files.js';
import { orderBy, pageOffset, searchCondition } from '../../lib/list.js';
import { getTimezone } from '../../lib/settings.js';

export type MediaRow = typeof media.$inferSelect;

const usageCountSql = sql<number>`(SELECT count(*) FROM ${slideMedia} WHERE ${slideMedia.mediaId} = ${media.id})`;

export function mediaUrl(row: Pick<MediaRow, 'filePath'>): string {
  return `/media/${row.filePath}`;
}

export function thumbUrl(thumbPath: string | null): string | null {
  return thumbPath ? `/thumbs/${thumbPath}` : null;
}

export function toMediaDto(row: MediaRow, usageCount = 0): MediaDto {
  return {
    id: row.id,
    uid: row.uid,
    kind: row.kind,
    originalName: row.originalName,
    mime: row.mime,
    sizeBytes: row.sizeBytes,
    width: row.width,
    height: row.height,
    durationMs: row.durationMs,
    url: mediaUrl(row),
    thumbUrl: thumbUrl(row.thumbPath),
    importId: row.importId,
    usageCount,
    createdAt: row.createdAt,
  };
}

export function toRenderMedia(row: MediaRow): RenderMediaDto {
  return {
    id: row.id,
    kind: row.kind,
    url: mediaUrl(row),
    width: row.width,
    height: row.height,
    durationMs: row.durationMs,
  };
}

export interface IngestOptions {
  userId: number | null;
  importId?: number | null;
}

/**
 * Registra un file caricato come media: controlla il tipo dal contenuto, evita i
 * duplicati (stesso checksum), lo sposta in `media/`, legge le dimensioni e crea la thumbnail.
 * Il file temporaneo viene sempre consumato (spostato o rimosso).
 */
export async function ingestFile(
  db: Db,
  config: Config,
  tmpFile: string,
  originalName: string,
  opts: IngestOptions,
): Promise<{ row: MediaRow; duplicate: boolean }> {
  try {
    const type = await detectMediaType(tmpFile);
    if (!type) {
      throw new AppError(
        'VALIDATION_ERROR',
        `"${originalName}": tipo di file non supportato (ammessi JPEG, PNG, WebP, GIF, SVG, MP4, WebM)`,
      );
    }
    const [checksum, { size }] = await Promise.all([sha256File(tmpFile), stat(tmpFile)]);

    const existing = db
      .select()
      .from(media)
      .where(and(eq(media.checksum, checksum), eq(media.sizeBytes, size)))
      .get();
    if (existing) {
      await removeQuietly(tmpFile);
      return { row: existing, duplicate: true };
    }

    const uid = randomUUID();
    const fileName = `${uid}.${MEDIA_MIME_TYPES[type.mime]}`;
    const dest = path.join(config.mediaDir, fileName);
    await moveFile(tmpFile, dest);

    const thumbName = `${uid}.webp`;
    const thumbFile = path.join(config.thumbsDir, thumbName);
    let width: number | null = null;
    let height: number | null = null;
    let durationMs: number | null = null;
    let hasThumb = false;

    try {
      if (type.kind === 'image') {
        ({ width, height } = await imageInfo(dest));
        await writeImageThumb(dest, thumbFile);
        hasThumb = true;
      } else {
        ({ width, height, durationMs } = await videoInfo(dest));
        hasThumb = await writeVideoThumb(dest, thumbFile, durationMs);
      }
    } catch (err) {
      await removeQuietly(dest);
      await removeQuietly(thumbFile);
      throw new AppError(
        'VALIDATION_ERROR',
        `"${originalName}": file danneggiato o non leggibile`,
        {
          cause: String(err),
        },
      );
    }

    const name = originalName.trim().slice(0, 200) || fileName;
    const row = db
      .insert(media)
      .values({
        uid,
        kind: type.kind,
        originalName: name,
        mime: type.mime,
        sizeBytes: size,
        width,
        height,
        durationMs,
        checksum,
        filePath: fileName,
        thumbPath: hasThumb ? thumbName : null,
        importId: opts.importId ?? null,
        searchText: normalizeSearchText(name),
        createdBy: opts.userId,
      })
      .returning()
      .get();
    return { row, duplicate: false };
  } finally {
    await removeQuietly(tmpFile);
  }
}

const SORT_COLUMNS = {
  createdAt: media.createdAt,
  name: media.originalName,
  sizeBytes: media.sizeBytes,
  durationMs: media.durationMs,
};

function whereFor(db: Db, q: MediaListQuery): SQL | undefined {
  const tz = q.createdFrom || q.createdTo ? getTimezone(db) : 'UTC';
  const used = sql`EXISTS (SELECT 1 FROM ${slideMedia} WHERE ${slideMedia.mediaId} = ${media.id})`;
  return and(
    searchCondition(media.searchText, q.q),
    q.kind?.length ? inArray(media.kind, q.kind) : undefined,
    q.inUse === undefined ? undefined : q.inUse ? used : sql`NOT ${used}`,
    q.importId ? eq(media.importId, q.importId) : undefined,
    q.createdFrom ? gte(media.createdAt, zonedDayStart(q.createdFrom, tz)) : undefined,
    q.createdTo ? lt(media.createdAt, zonedDayStart(q.createdTo, tz, true)) : undefined,
  );
}

export function listMedia(db: Db, q: MediaListQuery) {
  const where = whereFor(db, q);
  const rows = db
    .select({ row: media, usage: usageCountSql })
    .from(media)
    .where(where)
    .orderBy(...orderBy(SORT_COLUMNS, q.sort, q.order, media.id))
    .limit(pageOffset(q).limit)
    .offset(pageOffset(q).offset)
    .all();
  const total = db.select({ n: count() }).from(media).where(where).get()?.n ?? 0;
  return { items: rows.map((r) => toMediaDto(r.row, r.usage)), total };
}

export function mediaIdsForFilter(db: Db, filter: Record<string, string>, limit: number): number[] {
  const q = mediaListQuerySchema.parse(filter);
  return db
    .select({ id: media.id })
    .from(media)
    .where(whereFor(db, q))
    .limit(limit)
    .all()
    .map((r) => r.id);
}

export function getMedia(db: Db, id: number): MediaRow {
  const row = db.select().from(media).where(eq(media.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Media non trovato');
  return row;
}

export function mediaUsedBy(db: Db, id: number): { id: number; name: string }[] {
  return db
    .select({ id: slides.id, name: slides.name })
    .from(slideMedia)
    .innerJoin(slides, eq(slides.id, slideMedia.slideId))
    .where(eq(slideMedia.mediaId, id))
    .orderBy(slides.name)
    .all();
}

export function getMediaDetail(db: Db, id: number): MediaDetailDto {
  const row = getMedia(db, id);
  const usedBy = mediaUsedBy(db, id);
  return { ...toMediaDto(row, usedBy.length), usedBy };
}

/** Elimina record e file. Il chiamante deve aver verificato che il media non sia in uso. */
export async function deleteMediaRows(db: Db, config: Config, rows: MediaRow[]): Promise<void> {
  if (!rows.length) return;
  db.delete(media)
    .where(
      inArray(
        media.id,
        rows.map((r) => r.id),
      ),
    )
    .run();
  for (const r of rows) {
    await removeQuietly(path.join(config.mediaDir, r.filePath));
    if (r.thumbPath) await removeQuietly(path.join(config.thumbsDir, r.thumbPath));
  }
}

export function isMediaInUse(db: Db, id: number): boolean {
  return !!db
    .select({ id: slideMedia.slideId })
    .from(slideMedia)
    .where(eq(slideMedia.mediaId, id))
    .get();
}
