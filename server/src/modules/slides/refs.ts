import {
  COMPOSITION_MAX_DEPTH,
  includedSlideIds,
  type CompositionConfig,
  type SlideContent,
} from '@lookatme/shared';
import { eq, inArray, sql } from 'drizzle-orm';
import { slideRefs, slides } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import type { Tx } from '../tags/service.js';

/**
 * Slide incluse nelle composizioni (vedi specs/08-slide.md#composition): niente cicli,
 * al massimo COMPOSITION_MAX_DEPTH livelli di inclusione.
 */

/** Limite di sicurezza nelle visite del grafo (i cicli non dovrebbero esistere). */
const VISIT_LIMIT = 10;

function refCounts(content: SlideContent): Map<number, number> {
  const out = new Map<number, number>();
  if (content.type !== 'composition') return out;
  for (const l of content.config.layers) {
    if (l.content.type === 'slide') {
      out.set(l.content.slideId, (out.get(l.content.slideId) ?? 0) + 1);
    }
  }
  return out;
}

/** Slide incluse direttamente da ciascuna delle slide indicate. */
function childrenOf(db: Tx, ids: number[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (!ids.length) return out;
  for (const r of db.select().from(slideRefs).where(inArray(slideRefs.slideId, ids)).all()) {
    out.set(r.slideId, [...(out.get(r.slideId) ?? []), r.refSlideId]);
  }
  return out;
}

/** Composizioni che includono direttamente ciascuna delle slide indicate. */
function parentsOf(db: Tx, ids: number[]): Map<number, number[]> {
  const out = new Map<number, number[]>();
  if (!ids.length) return out;
  for (const r of db.select().from(slideRefs).where(inArray(slideRefs.refSlideId, ids)).all()) {
    out.set(r.refSlideId, [...(out.get(r.refSlideId) ?? []), r.slideId]);
  }
  return out;
}

/** Composizioni che includono la slide, anche indirettamente. */
export function ancestorsOf(db: Tx, slideId: number): number[] {
  const seen = new Set<number>();
  let frontier = [slideId];
  for (let depth = 0; frontier.length && depth < VISIT_LIMIT; depth++) {
    const parents = parentsOf(db, frontier);
    frontier = [...new Set([...parents.values()].flat())].filter((id) => !seen.has(id));
    for (const id of frontier) seen.add(id);
  }
  seen.delete(slideId);
  return [...seen];
}

/** Tutte le slide incluse (anche annidate) a partire da quelle indicate, esse escluse. */
export function includedClosure(db: Tx, slideIds: number[]): number[] {
  const start = new Set(slideIds);
  const seen = new Set<number>();
  let frontier = [...start];
  for (let depth = 0; frontier.length && depth < VISIT_LIMIT; depth++) {
    const children = childrenOf(db, frontier);
    frontier = [...new Set([...children.values()].flat())].filter(
      (id) => !seen.has(id) && !start.has(id),
    );
    for (const id of frontier) seen.add(id);
  }
  return [...seen];
}

/** Livelli di inclusione sotto una slide (0 = non include nulla). */
function depthBelow(db: Tx, slideId: number, guard = 0): number {
  if (guard > VISIT_LIMIT) return guard;
  const children = childrenOf(db, [slideId]).get(slideId) ?? [];
  return children.length ? 1 + Math.max(...children.map((c) => depthBelow(db, c, guard + 1))) : 0;
}

/** Livelli di inclusione sopra una slide (0 = nessuna composizione la include). */
function depthAbove(db: Tx, slideId: number, guard = 0): number {
  if (guard > VISIT_LIMIT) return guard;
  const parents = parentsOf(db, [slideId]).get(slideId) ?? [];
  return parents.length ? 1 + Math.max(...parents.map((p) => depthAbove(db, p, guard + 1))) : 0;
}

/**
 * Verifica le slide incluse da un contenuto: esistono, non creano cicli e non superano
 * la profondità massima. Gli errori indicano il livello interessato.
 */
export function checkSlideRefs(db: Tx, slideId: number | null, content: SlideContent): void {
  if (content.type !== 'composition') return;
  const layers = content.config.layers;
  const refs = includedSlideIds(content);
  if (!refs.length) return;

  const existing = new Set(
    db
      .select({ id: slides.id })
      .from(slides)
      .where(inArray(slides.id, refs))
      .all()
      .map((r) => r.id),
  );
  const forbidden = new Set(slideId ? [slideId, ...ancestorsOf(db, slideId)] : []);
  const above = slideId ? depthAbove(db, slideId) : 0;

  const fail = (index: number, message: string): never => {
    throw new AppError('VALIDATION_ERROR', message, {
      [`config.layers.${index}.content.slideId`]: [message],
    });
  };
  layers.forEach((l, i) => {
    if (l.content.type !== 'slide') return;
    const ref = l.content.slideId;
    if (!existing.has(ref)) fail(i, 'La slide inclusa non esiste più');
    if (forbidden.has(ref)) fail(i, 'La slide includerebbe sé stessa (ciclo)');
    if (above + 1 + depthBelow(db, ref) > COMPOSITION_MAX_DEPTH) {
      fail(i, `Troppe slide incluse una dentro l'altra (massimo ${COMPOSITION_MAX_DEPTH} livelli)`);
    }
  });
}

/** Riallinea l'indice delle slide incluse. */
export function syncSlideRefs(db: Tx, slideId: number, content: SlideContent): void {
  db.delete(slideRefs).where(eq(slideRefs.slideId, slideId)).run();
  const counts = refCounts(content);
  if (counts.size) {
    db.insert(slideRefs)
      .values([...counts].map(([refSlideId, count]) => ({ slideId, refSlideId, count })))
      .run();
  }
}

/** Composizioni che includono le slide indicate (per "Usata in" e per l'eliminazione). */
export function compositionUsage(db: Tx, slideIds: number[]) {
  if (!slideIds.length) return [];
  return db
    .select({
      slideId: slideRefs.refSlideId,
      id: slides.id,
      name: slides.name,
      count: slideRefs.count,
    })
    .from(slideRefs)
    .innerJoin(slides, eq(slides.id, slideRefs.slideId))
    .where(inArray(slideRefs.refSlideId, slideIds))
    .orderBy(sql`lower(${slides.name})`)
    .all();
}

/**
 * Toglie dalle composizioni i livelli che includono le slide indicate (eliminazione forzata).
 * Restituisce le composizioni modificate.
 */
export function detachFromCompositions(db: Tx, slideIds: number[]): number[] {
  const users = [...new Set(compositionUsage(db, slideIds).map((u) => u.id))];
  const removed = new Set(slideIds);
  for (const id of users) {
    const row = db.select().from(slides).where(eq(slides.id, id)).get();
    if (!row || row.type !== 'composition') continue;
    const config = row.config as CompositionConfig;
    const next: CompositionConfig = {
      ...config,
      layers: config.layers.filter(
        (l) => !(l.content.type === 'slide' && removed.has(l.content.slideId)),
      ),
    };
    db.update(slides).set({ config: next, updatedAt: Date.now() }).where(eq(slides.id, id)).run();
    syncSlideRefs(db, id, { type: 'composition', config: next });
  }
  return users;
}
