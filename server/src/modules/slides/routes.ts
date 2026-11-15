import {
  slideInputSchema,
  slidesBulkSchema,
  slidesListQuerySchema,
  type BulkResult,
  type SlideContent,
  type SlideDetailDto,
} from '@lookatme/shared';
import { and, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { slides, slideTags } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { listResponse, resolveSelection } from '../../lib/list.js';
import {
  addTagsToSlides,
  refreshSlideSearchText,
  resolveTagRefs,
  tagsForSlides,
} from '../tags/service.js';
import {
  checkContentMedia,
  getRenderData,
  getSlide,
  getSlideDetail,
  insertSlide,
  listSlides,
  setSlideTags,
  slideIdsForFilter,
  syncSlideMedia,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function slidesRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  app.get('/api/slides', viewer, async (request) => {
    const q = slidesListQuerySchema.parse(request.query);
    const { items, total } = listSlides(db, q);
    return listResponse(items, total, q);
  });

  app.get('/api/slides/:id', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return getSlideDetail(db, id);
  });

  app.get('/api/slides/:id/render-data', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return getRenderData(db, id);
  });

  app.post('/api/slides', editor, async (request, reply): Promise<SlideDetailDto> => {
    const me = currentUser(request);
    const input = slideInputSchema.parse(request.body);
    const row = db.transaction((tx) =>
      insertSlide(tx, {
        name: input.name,
        content: { type: input.type, config: input.config } as SlideContent,
        defaultDurationMs: input.defaultDurationMs,
        tagIds: resolveTagRefs(tx, input, me.id),
        userId: me.id,
      }),
    );
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'slide',
      entityId: row.id,
      details: { name: row.name },
    });
    realtime.dataChanged('slides');
    realtime.dataChanged('tags');
    reply.status(201);
    return getSlideDetail(db, row.id);
  });

  app.put('/api/slides/:id', editor, async (request): Promise<SlideDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = slideInputSchema.parse(request.body);
    const content = { type: input.type, config: input.config } as SlideContent;
    db.transaction((tx) => {
      const existing = getSlide(tx, id);
      const { thumbPath } = checkContentMedia(tx, content);
      tx.update(slides)
        .set({
          name: input.name,
          type: content.type,
          config: content.config,
          defaultDurationMs: input.defaultDurationMs,
          // Le thumbnail di frame (e in futuro widget/composizioni) le genera il client.
          thumbPath:
            content.type === 'frame' && existing.type === 'frame' ? existing.thumbPath : thumbPath,
          updatedAt: Date.now(),
        })
        .where(eq(slides.id, id))
        .run();
      syncSlideMedia(tx, id, content);
      setSlideTags(tx, id, resolveTagRefs(tx, input, me.id));
      refreshSlideSearchText(tx, [id]);
    });
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'slide',
      entityId: id,
      details: { name: input.name },
    });
    realtime.dataChanged('slides', [id]);
    realtime.dataChanged('tags');
    return getSlideDetail(db, id);
  });

  app.post('/api/slides/:id/duplicate', editor, async (request, reply): Promise<SlideDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const [newId] = duplicateSlides(ctx, [id], ' (copia)', me.id);
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'slide',
      entityId: newId,
      details: { duplicateOf: id },
    });
    realtime.dataChanged('slides');
    reply.status(201);
    return getSlideDetail(db, newId!);
  });

  app.delete('/api/slides/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getSlide(db, id);
    // Da M3: controllo degli utilizzi in canali e composizioni (409 IN_USE, ?force=true).
    db.delete(slides).where(eq(slides.id, id)).run();
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'slide',
      entityId: id,
      details: { name: row.name },
    });
    realtime.dataChanged('slides', [id]);
    realtime.dataChanged('tags');
    realtime.dataChanged('media');
    return reply.status(204).send();
  });

  app.post('/api/slides/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const { selection, action } = slidesBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (f, limit) => slideIdsForFilter(db, f, limit));
    const result: BulkResult = { affected: 0, skipped: [] };
    if (!ids.length) return result;

    // Gli id restano nell'ordine della selezione (importante per l'aggiunta ai canali in M3).
    const existing = new Set(
      db
        .select({ id: slides.id })
        .from(slides)
        .where(inArray(slides.id, ids))
        .all()
        .map((r) => r.id),
    );
    const targets = ids.filter((id) => existing.has(id));

    switch (action.type) {
      case 'addTags':
      case 'setTags':
        db.transaction((tx) => {
          const tagIds = resolveTagRefs(tx, action, me.id);
          if (action.type === 'setTags') {
            tx.delete(slideTags).where(inArray(slideTags.slideId, targets)).run();
          }
          addTagsToSlides(tx, targets, tagIds);
          refreshSlideSearchText(tx, targets);
        });
        result.affected = targets.length;
        break;

      case 'removeTags':
        db.transaction((tx) => {
          tx.delete(slideTags)
            .where(
              and(inArray(slideTags.slideId, targets), inArray(slideTags.tagId, action.tagIds)),
            )
            .run();
          refreshSlideSearchText(tx, targets);
        });
        result.affected = targets.length;
        break;

      case 'setDefaultDuration':
        db.update(slides)
          .set({ defaultDurationMs: action.durationMs, updatedAt: Date.now() })
          .where(inArray(slides.id, targets))
          .run();
        result.affected = targets.length;
        break;

      case 'setDisplay': {
        const rows = db.select().from(slides).where(inArray(slides.id, targets)).all();
        db.transaction((tx) => {
          for (const r of rows) {
            if (r.type !== 'image' && r.type !== 'video') {
              result.skipped.push({
                id: r.id,
                reason: `"${r.name}" non è un'immagine né un video`,
              });
              continue;
            }
            const patch = Object.fromEntries(
              Object.entries({
                fit: action.fit,
                background: action.background,
                position: action.position,
              }).filter(([, v]) => v !== undefined),
            );
            tx.update(slides)
              .set({
                config: { ...r.config, ...patch } as SlideContent['config'],
                updatedAt: Date.now(),
              })
              .where(eq(slides.id, r.id))
              .run();
            result.affected++;
          }
        });
        break;
      }

      case 'duplicate':
        result.affected = duplicateSlides(ctx, targets, action.suffix, me.id).length;
        break;

      case 'delete':
        // Da M3: le slide usate in canali/composizioni vengono saltate (o tolte con force).
        db.delete(slides).where(inArray(slides.id, targets)).run();
        result.affected = targets.length;
        break;
    }

    audit(db, {
      userId: me.id,
      action: 'bulk',
      entity: 'slide',
      details: { action: action.type, count: result.affected, ids: targets.slice(0, 200) },
    });
    realtime.dataChanged('slides');
    if (['addTags', 'setTags', 'removeTags', 'delete', 'duplicate'].includes(action.type)) {
      realtime.dataChanged('tags');
    }
    if (action.type === 'delete') realtime.dataChanged('media');
    return result;
  });
}

/** Duplica le slide con tag e media; restituisce i nuovi id nello stesso ordine. */
function duplicateSlides(ctx: AppContext, ids: number[], suffix: string, userId: number): number[] {
  const { db } = ctx;
  return db.transaction((tx) => {
    const tagMap = tagsForSlides(tx, ids);
    const out: number[] = [];
    for (const id of ids) {
      const s = getSlide(tx, id);
      const copy = tx
        .insert(slides)
        .values({
          name: `${s.name}${suffix}`.slice(0, 200),
          type: s.type,
          config: s.config,
          defaultDurationMs: s.defaultDurationMs,
          thumbPath: s.thumbPath,
          createdBy: userId,
        })
        .returning()
        .get();
      syncSlideMedia(tx, copy.id, { type: s.type, config: s.config } as SlideContent);
      setSlideTags(
        tx,
        copy.id,
        (tagMap.get(id) ?? []).map((t) => t.id),
      );
      out.push(copy.id);
    }
    refreshSlideSearchText(tx, out);
    return out;
  });
}
