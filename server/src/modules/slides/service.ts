import {
  compositionMediaIds,
  slidesListQuerySchema,
  type CompositionConfig,
  zonedDayStart,
  type RenderDataDto,
  type RenderMediaDto,
  type RenderSlideDto,
  type SlideContent,
  type SlideDetailDto,
  type SlideDto,
  type SlidesListQuery,
} from '@lookatme/shared';
import { and, count, eq, gte, inArray, lt, sql, type SQL } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { channels, channelSlides, media, slideMedia, slides, slideTags } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { orderBy, pageOffset, searchCondition } from '../../lib/list.js';
import { getTimezone } from '../../lib/settings.js';
import { thumbUrl, toRenderMedia } from '../media/service.js';
import { refreshSlideSearchText, tagsForSlides, type Tx } from '../tags/service.js';
import {
  ancestorsOf,
  checkSlideRefs,
  compositionUsage,
  includedClosure,
  syncSlideRefs,
} from './refs.js';

export type SlideRow = typeof slides.$inferSelect;

/** Media principale di più slide in una sola query. */
export function mediaForSlides(db: Tx, slideIds: number[]): Map<number, RenderMediaDto> {
  if (!slideIds.length) return new Map();
  return new Map(
    db
      .select({ slideId: slideMedia.slideId, m: media })
      .from(slideMedia)
      .innerJoin(media, eq(media.id, slideMedia.mediaId))
      .where(inArray(slideMedia.slideId, slideIds))
      .all()
      .map((r) => [r.slideId, toRenderMedia(r.m)]),
  );
}

export function toSlideDto(
  row: SlideRow,
  tags: SlideDto['tags'] = [],
  slideMediaDto: RenderMediaDto | null = null,
): SlideDto {
  return {
    id: row.id,
    name: row.name,
    type: row.type,
    config: row.config,
    defaultDurationMs: row.defaultDurationMs,
    thumbUrl: thumbUrl(row.thumbPath),
    importId: row.importId,
    tags,
    media: slideMediaDto,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** Media usati dal contenuto di una slide. */
export function mediaIdsOf(content: SlideContent): number[] {
  switch (content.type) {
    case 'image':
    case 'video':
      return [content.config.mediaId];
    case 'frame':
    case 'widget':
      return [];
    case 'composition':
      return compositionMediaIds(content.config);
  }
}

/** Media di una composizione: esistono e sono del tipo giusto (errore sul livello). */
function checkCompositionMedia(db: Tx, config: CompositionConfig): void {
  const ids = compositionMediaIds(config);
  if (!ids.length) return;
  const kinds = new Map(
    db
      .select({ id: media.id, kind: media.kind })
      .from(media)
      .where(inArray(media.id, ids))
      .all()
      .map((r) => [r.id, r.kind]),
  );
  const check = (path: string, id: number, kind: 'image' | 'video') => {
    const found = kinds.get(id);
    const message = !found
      ? 'Il media scelto non esiste più'
      : found !== kind
        ? kind === 'image'
          ? "Scegli un'immagine"
          : 'Scegli un video'
        : null;
    if (message) throw new AppError('VALIDATION_ERROR', message, { [path]: [message] });
  };
  const bg = config.canvas.background.mediaId;
  if (bg) check('config.canvas.background.mediaId', bg, 'image');
  config.layers.forEach((l, i) => {
    if (l.content.type === 'image' || l.content.type === 'video') {
      check(`config.layers.${i}.content.mediaId`, l.content.mediaId, l.content.type);
    }
  });
}

/**
 * Verifica che i media referenziati esistano e siano del tipo giusto;
 * restituisce la thumbnail da usare per la slide.
 */
export function checkContentMedia(db: Tx, content: SlideContent): { thumbPath: string | null } {
  if (content.type === 'composition') {
    checkCompositionMedia(db, content.config);
    // Miniatura: quella dell'immagine di sfondo (lo schema dei livelli lo disegna il client).
    const bg = content.config.canvas.background.mediaId;
    const row = bg
      ? db.select({ thumbPath: media.thumbPath }).from(media).where(eq(media.id, bg)).get()
      : undefined;
    return { thumbPath: row?.thumbPath ?? null };
  }
  const ids = mediaIdsOf(content);
  if (!ids.length) return { thumbPath: null };
  const row = db.select().from(media).where(eq(media.id, ids[0]!)).get();
  if (!row) {
    throw new AppError('VALIDATION_ERROR', 'Il media scelto non esiste più', {
      'config.mediaId': ['Media non trovato'],
    });
  }
  if (row.kind !== content.type) {
    const expected = content.type === 'image' ? "un'immagine" : 'un video';
    throw new AppError('VALIDATION_ERROR', `Il media scelto non è ${expected}`, {
      'config.mediaId': [`Scegli ${expected}`],
    });
  }
  return { thumbPath: row.thumbPath };
}

/** Riallinea l'indice slide → media. */
export function syncSlideMedia(db: Tx, slideId: number, content: SlideContent): void {
  db.delete(slideMedia).where(eq(slideMedia.slideId, slideId)).run();
  const ids = mediaIdsOf(content);
  if (ids.length) {
    db.insert(slideMedia)
      .values(ids.map((mediaId) => ({ slideId, mediaId })))
      .onConflictDoNothing()
      .run();
  }
}

export function setSlideTags(db: Tx, slideId: number, tagIds: number[]): void {
  db.delete(slideTags).where(eq(slideTags.slideId, slideId)).run();
  if (tagIds.length) {
    db.insert(slideTags)
      .values(tagIds.map((tagId) => ({ slideId, tagId })))
      .run();
  }
}

export interface NewSlide {
  name: string;
  content: SlideContent;
  defaultDurationMs: number;
  tagIds: number[];
  userId: number | null;
  importId?: number | null;
}

/** Crea una slide con tag e indice dei media (da usare dentro una transazione). */
export function insertSlide(db: Tx, s: NewSlide): SlideRow {
  const { thumbPath } = checkContentMedia(db, s.content);
  checkSlideRefs(db, null, s.content);
  const row = db
    .insert(slides)
    .values({
      name: s.name,
      type: s.content.type,
      config: s.content.config,
      defaultDurationMs: s.defaultDurationMs,
      thumbPath,
      importId: s.importId ?? null,
      createdBy: s.userId,
    })
    .returning()
    .get();
  syncSlideMedia(db, row.id, s.content);
  syncSlideRefs(db, row.id, s.content);
  setSlideTags(db, row.id, s.tagIds);
  refreshSlideSearchText(db, [row.id]);
  return row;
}

const SORT_COLUMNS = {
  updatedAt: slides.updatedAt,
  name: sql`lower(${slides.name})`,
  type: slides.type,
  createdAt: slides.createdAt,
  defaultDurationMs: slides.defaultDurationMs,
};

function whereFor(db: Db, q: SlidesListQuery): SQL | undefined {
  const tz = q.createdFrom || q.createdTo ? getTimezone(db) : 'UTC';
  const tagIds = q.tags ?? [];
  let tagCondition: SQL | undefined;
  if (tagIds.length) {
    const list = sql.join(
      tagIds.map((id) => sql`${id}`),
      sql`, `,
    );
    tagCondition =
      q.tagMode === 'all'
        ? sql`(SELECT count(DISTINCT ${slideTags.tagId}) FROM ${slideTags} WHERE ${slideTags.slideId} = ${slides.id} AND ${slideTags.tagId} IN (${list})) = ${new Set(tagIds).size}`
        : sql`EXISTS (SELECT 1 FROM ${slideTags} WHERE ${slideTags.slideId} = ${slides.id} AND ${slideTags.tagId} IN (${list}))`;
  }
  return and(
    searchCondition(slides.searchText, q.q),
    q.type?.length ? inArray(slides.type, q.type) : undefined,
    tagCondition,
    q.untagged
      ? sql`NOT EXISTS (SELECT 1 FROM ${slideTags} WHERE ${slideTags.slideId} = ${slides.id})`
      : undefined,
    q.importId ? eq(slides.importId, q.importId) : undefined,
    q.channelId
      ? sql`EXISTS (SELECT 1 FROM ${channelSlides} WHERE ${channelSlides.slideId} = ${slides.id} AND ${channelSlides.channelId} = ${q.channelId})`
      : undefined,
    q.unused === undefined
      ? undefined
      : q.unused
        ? sql`NOT EXISTS (SELECT 1 FROM ${channelSlides} WHERE ${channelSlides.slideId} = ${slides.id})`
        : sql`EXISTS (SELECT 1 FROM ${channelSlides} WHERE ${channelSlides.slideId} = ${slides.id})`,
    q.createdBy ? eq(slides.createdBy, q.createdBy) : undefined,
    q.createdFrom ? gte(slides.createdAt, zonedDayStart(q.createdFrom, tz)) : undefined,
    q.createdTo ? lt(slides.createdAt, zonedDayStart(q.createdTo, tz, true)) : undefined,
  );
}

export function listSlides(db: Db, q: SlidesListQuery) {
  const where = whereFor(db, q);
  const rows = db
    .select()
    .from(slides)
    .where(where)
    .orderBy(...orderBy(SORT_COLUMNS, q.sort, q.order, slides.id))
    .limit(pageOffset(q).limit)
    .offset(pageOffset(q).offset)
    .all();
  const total = db.select({ n: count() }).from(slides).where(where).get()?.n ?? 0;
  const ids = rows.map((r) => r.id);
  const tagMap = tagsForSlides(db, ids);
  const mediaMap = mediaForSlides(db, ids);
  return { items: rows.map((r) => toSlideDto(r, tagMap.get(r.id), mediaMap.get(r.id))), total };
}

/** Id delle slide che rispettano i filtri, nell'ordine della lista. */
export function slideIdsForFilter(db: Db, filter: Record<string, string>, limit: number): number[] {
  const q = slidesListQuerySchema.parse(filter);
  return db
    .select({ id: slides.id })
    .from(slides)
    .where(whereFor(db, q))
    .orderBy(...orderBy(SORT_COLUMNS, q.sort, q.order, slides.id))
    .limit(limit)
    .all()
    .map((r) => r.id);
}

export function getSlide(db: Tx, id: number): SlideRow {
  const row = db.select().from(slides).where(eq(slides.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Slide non trovata');
  return row;
}

function mediaForSlide(db: Tx, slideId: number) {
  return mediaOfSlides(db, [slideId]);
}

/** Media (distinti) usati dalle slide indicate. */
export function mediaOfSlides(db: Tx, slideIds: number[]): RenderMediaDto[] {
  if (!slideIds.length) return [];
  const rows = db
    .select({ m: media })
    .from(slideMedia)
    .innerJoin(media, eq(media.id, slideMedia.mediaId))
    .where(inArray(slideMedia.slideId, slideIds))
    .all();
  return [...new Map(rows.map((r) => [r.m.id, toRenderMedia(r.m)])).values()];
}

/** Slide indicate più tutte quelle che includono (per renderer e manifest). */
export function renderBundle(db: Tx, slideIds: number[]) {
  const ids = [...new Set([...slideIds, ...includedClosure(db, slideIds)])];
  const rows = ids.length ? db.select().from(slides).where(inArray(slides.id, ids)).all() : [];
  return {
    slides: Object.fromEntries(
      rows.map((r) => [r.id, { id: r.id, type: r.type, config: r.config } as RenderSlideDto]),
    ),
    media: Object.fromEntries(mediaOfSlides(db, ids).map((m) => [m.id, m])),
  };
}

/** Canali che usano le slide indicate (le composizioni: `compositionUsage`). */
export function slideUsage(db: Tx, slideIds: number[]) {
  if (!slideIds.length) return [];
  return db
    .select({
      slideId: channelSlides.slideId,
      id: channels.id,
      name: channels.name,
      count: sql<number>`count(*)`,
    })
    .from(channelSlides)
    .innerJoin(channels, eq(channels.id, channelSlides.channelId))
    .where(inArray(channelSlides.slideId, slideIds))
    .groupBy(channelSlides.slideId, channels.id)
    .orderBy(channels.name)
    .all();
}

export function getSlideDetail(db: Db, id: number): SlideDetailDto {
  const row = getSlide(db, id);
  return {
    ...toSlideDto(row, tagsForSlides(db, [id]).get(id)),
    media: mediaForSlide(db, id),
    usedBy: [
      ...slideUsage(db, [id]).map((u) => ({
        kind: 'channel' as const,
        id: u.id,
        name: u.name,
        count: u.count,
      })),
      ...compositionUsage(db, [id]).map((u) => ({
        kind: 'composition' as const,
        id: u.id,
        name: u.name,
        count: u.count,
      })),
    ],
    ancestors: ancestorsOf(db, id),
  };
}

export function getRenderData(db: Db, id: number): RenderDataDto {
  const row = getSlide(db, id);
  const bundle = renderBundle(db, [id]);
  delete bundle.slides[id];
  return {
    slide: { id: row.id, type: row.type, config: row.config },
    media: bundle.media,
    slides: bundle.slides,
  };
}
