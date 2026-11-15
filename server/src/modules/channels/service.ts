import {
  channelsListQuerySchema,
  type ChannelDetailDto,
  type ChannelDto,
  type ChannelItemInput,
} from '@lookatme/shared';
import { and, asc, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { channels, channelSlides, screens, slides } from '../../db/schema.js';
import { isUniqueViolation } from '../../lib/dbErrors.js';
import { AppError } from '../../lib/errors.js';
import { orderBy, pageOffset, searchCondition } from '../../lib/list.js';
import { mediaForSlides, toSlideDto } from '../slides/service.js';
import { tagsForSlides, type Tx } from '../tags/service.js';

export type ChannelRow = typeof channels.$inferSelect;

const itemCountSql = sql<number>`(SELECT count(*) FROM ${channelSlides} WHERE ${channelSlides.channelId} = ${channels.id})`;
const screenCountSql = sql<number>`(SELECT count(*) FROM ${screens} WHERE ${screens.defaultChannelId} = ${channels.id})`;

export const channelSearchText = (c: { name: string; slug: string; description: string }) =>
  normalizeSearchText(`${c.name} ${c.slug} ${c.description}`);

export function toChannelDto(row: ChannelRow, itemCount: number, screenCount: number): ChannelDto {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    layout: row.layout,
    layoutOptions: row.layoutOptions,
    background: row.background,
    itemCount,
    screenCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

type ListQuery = ReturnType<typeof channelsListQuerySchema.parse>;

function whereFor(q: ListQuery): SQL | undefined {
  return and(
    searchCondition(channels.searchText, q.q),
    q.layout?.length ? inArray(channels.layout, q.layout) : undefined,
    q.screenId
      ? sql`${channels.id} IN (SELECT ${screens.defaultChannelId} FROM ${screens} WHERE ${screens.id} = ${q.screenId})`
      : undefined,
  );
}

export function listChannels(db: Db, q: ListQuery) {
  const where = whereFor(q);
  const rows = db
    .select({ c: channels, items: itemCountSql, screens: screenCountSql })
    .from(channels)
    .where(where)
    .orderBy(
      ...orderBy(
        {
          name: sql`lower(${channels.name})`,
          layout: channels.layout,
          itemCount: itemCountSql,
          updatedAt: channels.updatedAt,
        },
        q.sort,
        q.order,
        channels.id,
      ),
    )
    .limit(pageOffset(q).limit)
    .offset(pageOffset(q).offset)
    .all();
  const total = db.select({ n: count() }).from(channels).where(where).get()?.n ?? 0;
  return { items: rows.map((r) => toChannelDto(r.c, r.items, r.screens)), total };
}

export function channelIdsForFilter(
  db: Db,
  filter: Record<string, string>,
  limit: number,
): number[] {
  const q = channelsListQuerySchema.parse(filter);
  return db
    .select({ id: channels.id })
    .from(channels)
    .where(whereFor(q))
    .limit(limit)
    .all()
    .map((r) => r.id);
}

export function getChannel(db: Tx, id: number): ChannelRow {
  const row = db.select().from(channels).where(eq(channels.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Canale non trovato');
  return row;
}

export function getChannelDetail(db: Db, id: number): ChannelDetailDto {
  const row = getChannel(db, id);
  const items = db
    .select({ i: channelSlides, s: slides })
    .from(channelSlides)
    .innerJoin(slides, eq(slides.id, channelSlides.slideId))
    .where(eq(channelSlides.channelId, id))
    .orderBy(asc(channelSlides.position), asc(channelSlides.id))
    .all();
  const slideIds = [...new Set(items.map((r) => r.s.id))];
  const tagMap = tagsForSlides(db, slideIds);
  const mediaMap = mediaForSlides(db, slideIds);
  const screenRows = db
    .select({ id: screens.id, name: screens.name })
    .from(screens)
    .where(eq(screens.defaultChannelId, id))
    .orderBy(screens.name)
    .all();
  return {
    ...toChannelDto(row, items.length, screenRows.length),
    items: items.map(({ i, s }) => ({
      id: i.id,
      slideId: i.slideId,
      position: i.position,
      durationMs: i.durationMs,
      isEnabled: i.isEnabled,
      validFrom: i.validFrom,
      validTo: i.validTo,
      slide: toSlideDto(s, tagMap.get(s.id), mediaMap.get(s.id)),
    })),
    screens: screenRows,
  };
}

/** Sostituisce tutti gli elementi del canale nell'ordine dato. */
export function replaceItems(
  db: Tx,
  channelId: number,
  items: ReturnType<typeof normalizeItems>,
): void {
  db.delete(channelSlides).where(eq(channelSlides.channelId, channelId)).run();
  for (let i = 0; i < items.length; i += 500) {
    const chunk = items.slice(i, i + 500).map((it, j) => ({ ...it, channelId, position: i + j }));
    if (chunk.length) db.insert(channelSlides).values(chunk).run();
  }
}

export function normalizeItems(items: ChannelItemInput[]) {
  return items.map((i) => ({
    slideId: i.slideId,
    durationMs: i.durationMs ?? null,
    isEnabled: i.isEnabled ?? true,
    validFrom: i.validFrom ?? null,
    validTo: i.validTo ?? null,
  }));
}

/** Verifica che tutte le slide esistano. */
export function checkSlidesExist(db: Tx, slideIds: number[]): void {
  const ids = [...new Set(slideIds)];
  if (!ids.length) return;
  const found = db.select({ id: slides.id }).from(slides).where(inArray(slides.id, ids)).all();
  if (found.length !== ids.length) {
    throw new AppError('VALIDATION_ERROR', 'Una o più slide non esistono più: ricarica la pagina');
  }
}

/** Aggiunge slide a un canale, all'inizio o alla fine, nell'ordine dato. */
export function addSlidesToChannel(
  db: Tx,
  channelId: number,
  slideIds: number[],
  position: 'start' | 'end',
  durationMs: number | null = null,
): void {
  if (!slideIds.length) return;
  const n = slideIds.length;
  let base: number;
  if (position === 'start') {
    db.update(channelSlides)
      .set({ position: sql`${channelSlides.position} + ${n}` })
      .where(eq(channelSlides.channelId, channelId))
      .run();
    base = 0;
  } else {
    const max = db
      .select({ m: sql<number | null>`max(${channelSlides.position})` })
      .from(channelSlides)
      .where(eq(channelSlides.channelId, channelId))
      .get()?.m;
    base = (max ?? -1) + 1;
  }
  for (let i = 0; i < n; i += 500) {
    db.insert(channelSlides)
      .values(
        slideIds.slice(i, i + 500).map((slideId, j) => ({
          channelId,
          slideId,
          position: base + i + j,
          durationMs,
        })),
      )
      .run();
  }
}

/** Inserisce una slide nella posizione indicata, spostando avanti le successive. */
export function insertSlideAt(db: Tx, channelId: number, slideId: number, position: number): void {
  db.update(channelSlides)
    .set({ position: sql`${channelSlides.position} + 1` })
    .where(
      and(eq(channelSlides.channelId, channelId), sql`${channelSlides.position} >= ${position}`),
    )
    .run();
  db.insert(channelSlides).values({ channelId, slideId, position }).run();
}

/** Esegue una scrittura trasformando lo slug duplicato in 409. */
export function withSlugConflict<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError('CONFLICT', 'Esiste già un elemento con questo slug', {
        slug: ['Slug già in uso'],
      });
    }
    throw err;
  }
}

/** Primo slug libero: "hall", "hall-2", "hall-3"… */
export function freeSlug(db: Tx, base: string, table: typeof channels | typeof screens): string {
  const root = base || 'nuovo';
  for (let i = 1; ; i++) {
    const candidate = i === 1 ? root : `${root.slice(0, 55)}-${i}`;
    const taken = db.select({ id: table.id }).from(table).where(eq(table.slug, candidate)).get();
    if (!taken) return candidate;
  }
}
