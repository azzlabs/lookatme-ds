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
import { channelSlides, channels, slides, slideTags } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requestT, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { listResponse, resolveSelection } from '../../lib/list.js';
import { addSlidesToChannel, getChannel } from '../channels/service.js';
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
  slideUsage,
  syncSlideMedia,
} from './service.js';
import { refreshFrameThumb, releaseFrameThumbs } from './frameThumbs.js';
import { checkSlideRefs, compositionUsage, detachFromCompositions, syncSlideRefs } from './refs.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function slidesRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime } = ctx;

  /** Web page thumbnails, in the background (doesn't slow down saving). */
  const pending = new Set<Promise<void>>();
  const updateFrameThumb = (id: number, content: SlideContent) => {
    if (content.type !== 'frame') return;
    const task = refreshFrameThumb(
      { db, fetcher: ctx.fetcher, thumbsDir: ctx.config.thumbsDir, log: app.log },
      id,
      content.config,
      () => realtime.dataChanged('slides', [id]),
    ).finally(() => pending.delete(task));
    pending.add(task);
  };
  // On close, wait for thumbnails in progress (they use the database).
  app.addHook('onClose', async () => {
    await Promise.allSettled([...pending]);
  });
  const thumbsOf = (ids: number[]) =>
    ids.length
      ? db
          .select({ p: slides.thumbPath })
          .from(slides)
          .where(inArray(slides.id, ids))
          .all()
          .map((r) => r.p)
      : [];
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
    updateFrameThumb(row.id, { type: input.type, config: input.config } as SlideContent);
    reply.status(201);
    return getSlideDetail(db, row.id);
  });

  app.put('/api/slides/:id', editor, async (request): Promise<SlideDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = slideInputSchema.parse(request.body);
    const content = { type: input.type, config: input.config } as SlideContent;
    const before = getSlide(db, id);
    const sameFrame =
      content.type === 'frame' &&
      before.type === 'frame' &&
      (before.config as { url: string }).url === content.config.url;
    db.transaction((tx) => {
      const existing = getSlide(tx, id);
      const { thumbPath } = checkContentMedia(tx, content);
      checkSlideRefs(tx, id, content);
      tx.update(slides)
        .set({
          name: input.name,
          type: content.type,
          config: content.config,
          defaultDurationMs: input.defaultDurationMs,
          // Web pages: the thumbnail stays until the address changes (then it is regenerated).
          thumbPath: content.type === 'frame' ? (sameFrame ? existing.thumbPath : null) : thumbPath,
          updatedAt: Date.now(),
        })
        .where(eq(slides.id, id))
        .run();
      syncSlideMedia(tx, id, content);
      syncSlideRefs(tx, id, content);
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
    if (!sameFrame || !before.thumbPath) updateFrameThumb(id, content);
    if (!sameFrame) await releaseFrameThumbs(db, ctx.config.thumbsDir, [before.thumbPath]);
    return getSlideDetail(db, id);
  });

  app.post('/api/slides/:id/duplicate', editor, async (request, reply): Promise<SlideDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const [newId] = duplicateSlides(ctx, [id], requestT(request)('common.copySuffix'), me.id);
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
    const { force } = z
      .object({ force: z.enum(['true', 'false']).default('false') })
      .parse(request.query);
    const row = getSlide(db, id);
    const usage = slideUsage(db, [id]);
    const inCompositions = compositionUsage(db, [id]);
    if ((usage.length || inCompositions.length) && force !== 'true') {
      throw new AppError('IN_USE', 'errors.slides.inUse', {
        usedBy: [
          ...usage.map((u) => ({ kind: 'channel', id: u.id, name: u.name, count: u.count })),
          ...inCompositions.map((u) => ({
            kind: 'composition',
            id: u.id,
            name: u.name,
            count: u.count,
          })),
        ],
      });
    }
    db.transaction((tx) => {
      tx.delete(channelSlides).where(eq(channelSlides.slideId, id)).run();
      detachFromCompositions(tx, [id]);
      tx.delete(slides).where(eq(slides.id, id)).run();
    });
    await releaseFrameThumbs(db, ctx.config.thumbsDir, [row.thumbPath]);
    if (usage.length) realtime.dataChanged('channels');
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
    const t = requestT(request);
    const { selection, action } = slidesBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (f, limit) => slideIdsForFilter(db, f, limit));
    const result: BulkResult = { affected: 0, skipped: [] };
    if (!ids.length) return result;

    // Ids stay in selection order (important for adding to channels in M3).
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
                reason: t('errors.slides.notImageOrVideo', { name: r.name }),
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

      case 'delete': {
        const usage = [...slideUsage(db, targets), ...compositionUsage(db, targets)];
        const used = new Set(usage.map((u) => u.slideId));
        let deletable = targets;
        if (!action.force && used.size) {
          deletable = targets.filter((id) => !used.has(id));
          const names = new Map(
            db
              .select({ id: slides.id, name: slides.name })
              .from(slides)
              .where(inArray(slides.id, [...used]))
              .all()
              .map((r) => [r.id, r.name]),
          );
          for (const id of used) {
            result.skipped.push({
              id,
              reason: t('errors.slides.inUseNamed', { name: names.get(id) ?? '' }),
            });
          }
        }
        if (deletable.length) {
          const thumbs = thumbsOf(deletable);
          db.transaction((tx) => {
            tx.delete(channelSlides).where(inArray(channelSlides.slideId, deletable)).run();
            detachFromCompositions(tx, deletable);
            tx.delete(slides).where(inArray(slides.id, deletable)).run();
          });
          await releaseFrameThumbs(db, ctx.config.thumbsDir, thumbs);
        }
        if (used.size) realtime.dataChanged('channels');
        result.affected = deletable.length;
        break;
      }

      case 'addToChannel':
        db.transaction((tx) => {
          getChannel(tx, action.channelId);
          addSlidesToChannel(tx, action.channelId, targets, action.position, action.durationMs);
          tx.update(channels)
            .set({ updatedAt: Date.now() })
            .where(eq(channels.id, action.channelId))
            .run();
        });
        result.affected = targets.length;
        realtime.dataChanged('channels', [action.channelId]);
        break;

      case 'removeFromChannel':
      case 'removeFromAllChannels': {
        const where =
          action.type === 'removeFromChannel'
            ? and(
                inArray(channelSlides.slideId, targets),
                eq(channelSlides.channelId, action.channelId),
              )
            : inArray(channelSlides.slideId, targets);
        const removed = db.delete(channelSlides).where(where).run().changes;
        result.affected = removed;
        realtime.dataChanged('channels');
        break;
      }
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

/** Duplicates slides with tags and media; returns the new ids in the same order. */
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
      syncSlideRefs(tx, copy.id, { type: s.type, config: s.config } as SlideContent);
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
