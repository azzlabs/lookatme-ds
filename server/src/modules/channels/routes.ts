import {
  channelInputSchema,
  channelItemsInputSchema,
  channelsBulkSchema,
  channelsListQuerySchema,
  slugify,
  type BulkResult,
  type ChannelDetailDto,
  type Manifest,
  type Translator,
} from '@lookatme/shared';
import { asc, eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { channels, channelSlides } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requestT, requireRole } from '../../lib/auth.js';
import { listResponse, resolveSelection } from '../../lib/list.js';
import { getTimezone } from '../../lib/settings.js';
import { dataSourcesOf, loadChannelBundle, manifestVersion } from '../player/manifest.js';
import {
  channelIdsForFilter,
  channelSearchText,
  checkSlidesExist,
  freeSlug,
  getChannel,
  getChannelDetail,
  listChannels,
  normalizeItems,
  replaceItems,
  withSlugConflict,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function channelsRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  const changed = (ids?: number[]) => {
    realtime.dataChanged('channels', ids);
    realtime.dataChanged('slides');
  };

  app.get('/api/channels', viewer, async (request) => {
    const q = channelsListQuerySchema.parse(request.query);
    const { items, total } = listChannels(db, q);
    return listResponse(items, total, q);
  });

  app.get('/api/channels/:id', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return getChannelDetail(db, id);
  });

  /** Manifest of the channel alone, for the dashboard preview. */
  app.get('/api/channels/:id/preview-manifest', viewer, async (request): Promise<Manifest> => {
    const { id } = idParams.parse(request.params);
    getChannel(db, id);
    const bundle = loadChannelBundle(db, [id]);
    const content = {
      timezone: getTimezone(db),
      language: request.lang,
      screen: {
        id: 0,
        name: requestT(request)('common.preview'),
        location: '',
        width: 1920,
        height: 1080,
        orientation: 'landscape' as const,
      },
      defaultChannelId: id,
      schedules: [],
      ...bundle,
      dataSources: dataSourcesOf(bundle.slides),
    };
    return { version: manifestVersion(content), generatedAt: Date.now(), ...content };
  });

  app.post('/api/channels', editor, async (request, reply): Promise<ChannelDetailDto> => {
    const me = currentUser(request);
    const input = channelInputSchema.parse(request.body);
    const row = withSlugConflict(() =>
      db
        .insert(channels)
        .values({
          name: input.name,
          slug: input.slug,
          description: input.description,
          layout: input.layout,
          layoutOptions: input.layoutOptions,
          background: input.background,
          searchText: channelSearchText(input),
          createdBy: me.id,
        })
        .returning()
        .get(),
    );
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'channel',
      entityId: row.id,
      details: { name: row.name },
    });
    changed();
    reply.status(201);
    return getChannelDetail(db, row.id);
  });

  app.put('/api/channels/:id', editor, async (request): Promise<ChannelDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = channelInputSchema.parse(request.body);
    getChannel(db, id);
    withSlugConflict(() =>
      db
        .update(channels)
        .set({
          name: input.name,
          slug: input.slug,
          description: input.description,
          layout: input.layout,
          layoutOptions: input.layoutOptions,
          background: input.background,
          searchText: channelSearchText(input),
          updatedAt: Date.now(),
        })
        .where(eq(channels.id, id))
        .run(),
    );
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'channel',
      entityId: id,
      details: { name: input.name },
    });
    changed([id]);
    return getChannelDetail(db, id);
  });

  app.put('/api/channels/:id/items', editor, async (request): Promise<ChannelDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { items } = channelItemsInputSchema.parse(request.body);
    db.transaction((tx) => {
      getChannel(tx, id);
      checkSlidesExist(
        tx,
        items.map((i) => i.slideId),
      );
      replaceItems(tx, id, normalizeItems(items));
      tx.update(channels).set({ updatedAt: Date.now() }).where(eq(channels.id, id)).run();
    });
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'channel',
      entityId: id,
      details: { items: items.length },
    });
    changed([id]);
    return getChannelDetail(db, id);
  });

  app.post(
    '/api/channels/:id/duplicate',
    editor,
    async (request, reply): Promise<ChannelDetailDto> => {
      const me = currentUser(request);
      const { id } = idParams.parse(request.params);
      const [newId] = duplicateChannels(ctx, [id], me.id, requestT(request));
      audit(db, {
        userId: me.id,
        action: 'create',
        entity: 'channel',
        entityId: newId,
        details: { duplicateOf: id },
      });
      changed();
      reply.status(201);
      return getChannelDetail(db, newId!);
    },
  );

  app.delete('/api/channels/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getChannel(db, id);
    db.delete(channels).where(eq(channels.id, id)).run();
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'channel',
      entityId: id,
      details: { name: row.name },
    });
    changed([id]);
    realtime.dataChanged('screens');
    return reply.status(204).send();
  });

  app.post('/api/channels/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const { selection, action } = channelsBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (f, limit) => channelIdsForFilter(db, f, limit));
    let affected = 0;
    if (ids.length) {
      if (action.type === 'delete') {
        affected = db.delete(channels).where(inArray(channels.id, ids)).run().changes;
        realtime.dataChanged('screens');
      } else {
        affected = duplicateChannels(ctx, ids, me.id, requestT(request)).length;
      }
    }
    audit(db, {
      userId: me.id,
      action: 'bulk',
      entity: 'channel',
      details: { action: action.type, ids },
    });
    changed();
    return { affected, skipped: [] };
  });
}

/** Duplicates channels with all their items; slug and name made unique. */
function duplicateChannels(
  ctx: AppContext,
  ids: number[],
  userId: number,
  t: Translator,
): number[] {
  return ctx.db.transaction((tx) => {
    const out: number[] = [];
    for (const id of ids) {
      const c = getChannel(tx, id);
      const name = `${c.name}${t('common.copySuffix')}`.slice(0, 100);
      const slug = freeSlug(tx, slugify(`${c.slug}-${t('common.copySlug')}`), channels);
      const copy = tx
        .insert(channels)
        .values({
          name,
          slug,
          description: c.description,
          layout: c.layout,
          layoutOptions: c.layoutOptions,
          background: c.background,
          searchText: channelSearchText({ name, slug, description: c.description }),
          createdBy: userId,
        })
        .returning()
        .get();
      const items = tx
        .select()
        .from(channelSlides)
        .where(eq(channelSlides.channelId, id))
        .orderBy(asc(channelSlides.position), asc(channelSlides.id))
        .all();
      replaceItems(tx, copy.id, normalizeItems(items));
      out.push(copy.id);
    }
    return out;
  });
}
