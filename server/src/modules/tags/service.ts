import { tagColor, type TagDto } from '@lookatme/shared';
import { eq, inArray, sql } from 'drizzle-orm';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { slides, slideTags, tags } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';

export type TagRow = typeof tags.$inferSelect;
/** Db o transazione: entrambi espongono le stesse query sincrone. */
export type Tx = Pick<Db, 'select' | 'insert' | 'update' | 'delete'>;

export const toTagDto = (t: Pick<TagRow, 'id' | 'name' | 'color'>): TagDto => ({
  id: t.id,
  name: t.name,
  color: tagColor(t.name, t.color),
});

export function findTagByName(db: Tx, name: string): TagRow | undefined {
  return db
    .select()
    .from(tags)
    .where(sql`lower(${tags.name}) = lower(${name.trim()})`)
    .get();
}

/** Restituisce il tag con quel nome, creandolo se non esiste. */
export function ensureTag(db: Tx, name: string, userId: number | null): TagRow {
  const existing = findTagByName(db, name);
  if (existing) return existing;
  return db.insert(tags).values({ name: name.trim(), createdBy: userId }).returning().get();
}

/** Id dei tag da assegnare: esistenti (verificati) + nuovi per nome. */
export function resolveTagRefs(
  db: Tx,
  refs: { tagIds: number[]; newTags: string[] },
  userId: number | null,
): number[] {
  const ids = new Set<number>();
  if (refs.tagIds.length) {
    const found = db.select({ id: tags.id }).from(tags).where(inArray(tags.id, refs.tagIds)).all();
    if (found.length !== new Set(refs.tagIds).size) {
      throw new AppError('VALIDATION_ERROR', 'Uno o più tag non esistono più');
    }
    for (const f of found) ids.add(f.id);
  }
  for (const name of refs.newTags) ids.add(ensureTag(db, name, userId).id);
  return [...ids];
}

/** Tag di più slide in una sola query. */
export function tagsForSlides(db: Tx, slideIds: number[]): Map<number, TagDto[]> {
  const out = new Map<number, TagDto[]>();
  if (!slideIds.length) return out;
  const rows = db
    .select({ slideId: slideTags.slideId, id: tags.id, name: tags.name, color: tags.color })
    .from(slideTags)
    .innerJoin(tags, eq(tags.id, slideTags.tagId))
    .where(inArray(slideTags.slideId, slideIds))
    .orderBy(tags.name)
    .all();
  for (const r of rows) {
    const list = out.get(r.slideId) ?? [];
    list.push(toTagDto(r));
    out.set(r.slideId, list);
  }
  return out;
}

/** Ricalcola `search_text` (nome + tag) delle slide indicate. */
export function refreshSlideSearchText(db: Tx, slideIds: number[]): void {
  if (!slideIds.length) return;
  const tagMap = tagsForSlides(db, slideIds);
  const rows = db
    .select({ id: slides.id, name: slides.name })
    .from(slides)
    .where(inArray(slides.id, slideIds))
    .all();
  for (const r of rows) {
    const names = (tagMap.get(r.id) ?? []).map((t) => t.name).join(' ');
    db.update(slides)
      .set({ searchText: normalizeSearchText(`${r.name} ${names}`) })
      .where(eq(slides.id, r.id))
      .run();
  }
}

/** Slide che hanno un certo tag. */
export function slideIdsWithTag(db: Tx, tagId: number): number[] {
  return db
    .select({ id: slideTags.slideId })
    .from(slideTags)
    .where(eq(slideTags.tagId, tagId))
    .all()
    .map((r) => r.id);
}

export function addTagsToSlides(db: Tx, slideIds: number[], tagIds: number[]): void {
  if (!slideIds.length || !tagIds.length) return;
  const values = slideIds.flatMap((slideId) => tagIds.map((tagId) => ({ slideId, tagId })));
  for (let i = 0; i < values.length; i += 500) {
    db.insert(slideTags)
      .values(values.slice(i, i + 500))
      .onConflictDoNothing()
      .run();
  }
}

export function getTag(db: Tx, id: number): TagRow {
  const row = db.select().from(tags).where(eq(tags.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Tag non trovato');
  return row;
}

/** Sposta tutte le slide di `fromId` su `intoId` ed elimina `fromId`. Restituisce le slide toccate. */
export function mergeTag(db: Tx, fromId: number, intoId: number): number[] {
  if (fromId === intoId)
    throw new AppError('VALIDATION_ERROR', 'Non puoi unire un tag con sé stesso');
  getTag(db, intoId);
  const slideIds = slideIdsWithTag(db, fromId);
  addTagsToSlides(db, slideIds, [intoId]);
  db.delete(tags).where(eq(tags.id, fromId)).run();
  return slideIds;
}
