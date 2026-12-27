import { randomBytes } from 'node:crypto';
import {
  resolveChannel,
  screenCommandSchema,
  screenInputSchema,
  screensBulkSchema,
  screensListQuerySchema,
  type BulkResult,
  type ScreenDetailDto,
  type ScreenDto,
  type StatsDto,
} from '@lookatme/shared';
import { and, count, eq, inArray, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { channels, media, schedules, screens, slides } from '../../db/schema.js';
import { getTimezone } from '../../lib/settings.js';
import { rulesForScreen } from '../schedules/service.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requestT, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import {
  listResponse,
  orderBy,
  pageOffset,
  resolveSelection,
  searchCondition,
} from '../../lib/list.js';
import type { PlayerHub } from '../../realtime/playerHub.js';
import { withSlugConflict } from '../channels/service.js';
import { buildManifest } from '../player/manifest.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });
type ScreenRow = typeof screens.$inferSelect;
type ListQuery = ReturnType<typeof screensListQuerySchema.parse>;

export const newPublicKey = () => randomBytes(24).toString('base64url');
const screenSearchText = (s: { name: string; slug: string; location: string }) =>
  normalizeSearchText(`${s.name} ${s.slug} ${s.location}`);

function toScreenDto(row: ScreenRow, channelName: string | null, players: PlayerHub): ScreenDto {
  const status = players.currentStatus(row.id);
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    location: row.location,
    publicKey: row.publicKey,
    width: row.width,
    height: row.height,
    orientation: row.orientation,
    defaultChannel: row.defaultChannelId
      ? { id: row.defaultChannelId, name: channelName ?? '' }
      : null,
    online: players.isOnline(row.id),
    lastSeenAt: row.lastSeenAt,
    currentChannelId: status?.channelId ?? null,
    currentSlideId: status?.slideId ?? null,
    playerInfo: row.playerInfo ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/** List of ids in SQL (always at least one value, so `IN ()` stays valid). */
const idList = (ids: number[]) =>
  sql.join(
    (ids.length ? ids : [-1]).map((id) => sql`${id}`),
    sql`, `,
  );

function whereFor(q: ListQuery, online: number[]): SQL | undefined {
  return and(
    searchCondition(screens.searchText, q.q),
    q.status === 'online' ? sql`${screens.id} IN (${idList(online)})` : undefined,
    q.status === 'offline' ? sql`${screens.id} NOT IN (${idList(online)})` : undefined,
    q.channelId ? eq(screens.defaultChannelId, q.channelId) : undefined,
  );
}

function getScreen(db: Db, id: number): ScreenRow {
  const row = db.select().from(screens).where(eq(screens.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'errors.screens.notFound');
  return row;
}

function checkChannel(db: Db, channelId: number | null): string | null {
  if (channelId === null) return null;
  const c = db
    .select({ name: channels.name })
    .from(channels)
    .where(eq(channels.id, channelId))
    .get();
  if (!c) {
    throw new AppError('VALIDATION_ERROR', 'errors.channels.gone', {
      defaultChannelId: ['errors.channels.notFound'],
    });
  }
  return c.name;
}

export function screensRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime, players } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };
  const admin = { preHandler: requireRole('admin') };

  const detail = (id: number): ScreenDetailDto => {
    const row = getScreen(db, id);
    const channelName = row.defaultChannelId ? checkChannelName(row.defaultChannelId) : null;
    const dto = toScreenDto(row, channelName, players);
    const slideName = dto.currentSlideId
      ? (db
          .select({ name: slides.name })
          .from(slides)
          .where(eq(slides.id, dto.currentSlideId))
          .get()?.name ?? null)
      : null;
    const tz = getTimezone(db);
    const rules = rulesForScreen(db, id, tz);
    const r = resolveChannel(Date.now(), tz, rules, row.defaultChannelId);
    const scheduleRow = r.scheduleId
      ? db
          .select({ id: schedules.id, name: schedules.name })
          .from(schedules)
          .where(eq(schedules.id, r.scheduleId))
          .get()
      : undefined;
    return {
      ...dto,
      currentSlideName: slideName,
      recentErrors: players.recentErrors(id),
      scheduled: {
        channel: r.channelId
          ? { id: r.channelId, name: checkChannelName(r.channelId) ?? '' }
          : null,
        schedule: scheduleRow ? { id: scheduleRow.id, name: scheduleRow.name } : null,
        until: r.until,
      },
      scheduleCount:
        db.select({ n: count() }).from(schedules).where(eq(schedules.screenId, id)).get()?.n ?? 0,
    };
  };
  const checkChannelName = (id: number) =>
    db.select({ name: channels.name }).from(channels).where(eq(channels.id, id)).get()?.name ??
    null;

  app.get('/api/screens', viewer, async (request) => {
    const q = screensListQuerySchema.parse(request.query);
    const online = players.onlineIds();
    const where = whereFor(q, online);
    const statusSql = sql`CASE WHEN ${screens.id} IN (${idList(online)}) THEN 0 ELSE 1 END`;
    const rows = db
      .select({ s: screens, channelName: channels.name })
      .from(screens)
      .leftJoin(channels, eq(channels.id, screens.defaultChannelId))
      .where(where)
      .orderBy(
        ...orderBy(
          {
            name: sql`lower(${screens.name})`,
            location: screens.location,
            lastSeenAt: screens.lastSeenAt,
            status: statusSql,
          },
          q.sort,
          q.order,
          screens.id,
        ),
      )
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(screens).where(where).get()?.n ?? 0;
    return listResponse(
      rows.map((r) => toScreenDto(r.s, r.channelName, players)),
      total,
      q,
    );
  });

  app.get('/api/screens/:id', viewer, async (request) => detail(idParams.parse(request.params).id));

  /** The screen's manifest for the dashboard preview (doesn't mark the player as online). */
  app.get('/api/screens/:id/manifest', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return buildManifest(db, getScreen(db, id));
  });

  app.post('/api/screens', editor, async (request, reply): Promise<ScreenDetailDto> => {
    const me = currentUser(request);
    const input = screenInputSchema.parse(request.body);
    checkChannel(db, input.defaultChannelId);
    const row = withSlugConflict(() =>
      db
        .insert(screens)
        .values({
          ...input,
          publicKey: newPublicKey(),
          searchText: screenSearchText(input),
          createdBy: me.id,
        })
        .returning()
        .get(),
    );
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'screen',
      entityId: row.id,
      details: { name: row.name },
    });
    realtime.dataChanged('screens');
    realtime.dataChanged('channels');
    reply.status(201);
    return detail(row.id);
  });

  app.put('/api/screens/:id', editor, async (request): Promise<ScreenDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = screenInputSchema.parse(request.body);
    getScreen(db, id);
    checkChannel(db, input.defaultChannelId);
    withSlugConflict(() =>
      db
        .update(screens)
        .set({ ...input, searchText: screenSearchText(input), updatedAt: Date.now() })
        .where(eq(screens.id, id))
        .run(),
    );
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'screen',
      entityId: id,
      details: { name: input.name },
    });
    realtime.dataChanged('screens', [id]);
    realtime.dataChanged('channels');
    return detail(id);
  });

  app.post('/api/screens/:id/regenerate-key', admin, async (request): Promise<ScreenDetailDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    getScreen(db, id);
    db.update(screens)
      .set({ publicKey: newPublicKey(), updatedAt: Date.now() })
      .where(eq(screens.id, id))
      .run();
    players.revoke(id);
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'screen',
      entityId: id,
      details: { regeneratedKey: true },
    });
    realtime.dataChanged('screens', [id]);
    return detail(id);
  });

  app.post('/api/screens/:id/commands', editor, async (request) => {
    const { id } = idParams.parse(request.params);
    const { command } = screenCommandSchema.parse(request.body);
    getScreen(db, id);
    return { delivered: players.command(id, command) };
  });

  app.delete('/api/screens/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getScreen(db, id);
    players.revoke(id);
    db.delete(screens).where(eq(screens.id, id)).run();
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'screen',
      entityId: id,
      details: { name: row.name },
    });
    realtime.dataChanged('screens', [id]);
    realtime.dataChanged('channels');
    return reply.status(204).send();
  });

  app.post('/api/screens/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const t = requestT(request);
    const { selection, action } = screensBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (f, limit) => {
      const q = screensListQuerySchema.parse(f);
      return db
        .select({ id: screens.id })
        .from(screens)
        .where(whereFor(q, players.onlineIds()))
        .limit(limit)
        .all()
        .map((r) => r.id);
    });
    const result: BulkResult = { affected: 0, skipped: [] };
    if (ids.length) {
      switch (action.type) {
        case 'setDefaultChannel':
          checkChannel(db, action.channelId);
          result.affected = db
            .update(screens)
            .set({ defaultChannelId: action.channelId, updatedAt: Date.now() })
            .where(inArray(screens.id, ids))
            .run().changes;
          break;
        case 'command':
          for (const id of ids) {
            if (players.command(id, action.command) > 0) result.affected++;
            else result.skipped.push({ id, reason: t('errors.screens.offline') });
          }
          break;
        case 'delete':
          for (const id of ids) players.revoke(id);
          result.affected = db.delete(screens).where(inArray(screens.id, ids)).run().changes;
          break;
      }
    }
    audit(db, { userId: me.id, action: 'bulk', entity: 'screen', details: { action, ids } });
    realtime.dataChanged('screens');
    realtime.dataChanged('channels');
    return result;
  });

  app.get('/api/stats', viewer, async (): Promise<StatsDto> => {
    const n = (table: typeof screens | typeof channels | typeof slides) =>
      db.select({ n: count() }).from(table).get()?.n ?? 0;
    const m = db
      .select({ n: count(), bytes: sql<number>`coalesce(sum(${media.sizeBytes}), 0)` })
      .from(media)
      .get();
    return {
      screens: { total: n(screens), online: players.onlineIds().length },
      channels: n(channels),
      slides: n(slides),
      media: { count: m?.n ?? 0, bytes: m?.bytes ?? 0 },
    };
  });
}
