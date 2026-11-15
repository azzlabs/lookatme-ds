import {
  computeTimeline,
  scheduleInputSchema,
  schedulesBulkSchema,
  schedulesListQuerySchema,
  timelineQuerySchema,
  zonedDayStart,
  type BulkResult,
  type ScheduleDto,
  type TimelineSegment,
  type UpcomingChangeDto,
} from '@lookatme/shared';
import { and, count, eq, gt, inArray, isNotNull, isNull, lt, or, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { channels, schedules, screens } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import {
  listResponse,
  orderBy,
  pageOffset,
  resolveSelection,
  searchCondition,
} from '../../lib/list.js';
import { getTimezone } from '../../lib/settings.js';
import {
  channelName,
  getSchedule,
  normalizeInput,
  rulesForScreen,
  scheduleDetail,
  scheduleValues,
  todayIn,
  toRule,
  toScheduleDto,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });
type ListQuery = ReturnType<typeof schedulesListQuerySchema.parse>;

function whereFor(q: ListQuery, today: string): SQL | undefined {
  return and(
    searchCondition(schedules.searchText, q.q),
    q.screenId ? eq(schedules.screenId, q.screenId) : undefined,
    q.channelId ? eq(schedules.channelId, q.channelId) : undefined,
    q.enabled === undefined ? undefined : eq(schedules.isEnabled, q.enabled),
    q.state === 'expired'
      ? and(isNotNull(schedules.endDate), lt(schedules.endDate, today))
      : undefined,
    q.state === 'future'
      ? and(isNotNull(schedules.startDate), gt(schedules.startDate, today))
      : undefined,
    q.state === 'active'
      ? and(
          or(isNull(schedules.endDate), sql`${schedules.endDate} >= ${today}`),
          or(isNull(schedules.startDate), sql`${schedules.startDate} <= ${today}`),
        )
      : undefined,
  );
}

export function schedulesRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  const changed = (ids?: number[]) => {
    realtime.dataChanged('schedules', ids);
    // I manifest degli schermi contengono le regole.
    realtime.dataChanged('screens');
  };

  app.get('/api/schedules', viewer, async (request) => {
    const q = schedulesListQuerySchema.parse(request.query);
    const where = whereFor(q, todayIn(getTimezone(db)));
    const rows = db
      .select({ s: schedules, screenName: screens.name, channelName: channels.name })
      .from(schedules)
      .innerJoin(screens, eq(screens.id, schedules.screenId))
      .innerJoin(channels, eq(channels.id, schedules.channelId))
      .where(where)
      .orderBy(
        ...orderBy(
          {
            priority: schedules.priority,
            name: sql`lower(${schedules.name})`,
            startDate: sql`coalesce(${schedules.startDate}, '')`,
            updatedAt: schedules.updatedAt,
          },
          q.sort,
          q.order,
          schedules.id,
        ),
      )
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(schedules).where(where).get()?.n ?? 0;
    return listResponse(
      rows.map((r) =>
        toScheduleDto(
          r.s,
          { id: r.s.screenId, name: r.screenName },
          { id: r.s.channelId, name: r.channelName },
        ),
      ),
      total,
      q,
    );
  });

  app.get('/api/schedules/:id', viewer, async (request) =>
    scheduleDetail(db, idParams.parse(request.params).id),
  );

  app.post('/api/screens/:id/schedules', editor, async (request, reply): Promise<ScheduleDto> => {
    const me = currentUser(request);
    const { id: screenId } = idParams.parse(request.params);
    if (!db.select({ id: screens.id }).from(screens).where(eq(screens.id, screenId)).get()) {
      throw new AppError('NOT_FOUND', 'Schermo non trovato');
    }
    const input = normalizeInput(scheduleInputSchema.parse(request.body));
    const row = db
      .insert(schedules)
      .values({
        ...scheduleValues(input, channelName(db, input.channelId)),
        screenId,
        createdBy: me.id,
      })
      .returning()
      .get();
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'schedule',
      entityId: row.id,
      details: { screenId, ...input },
    });
    changed();
    reply.status(201);
    return scheduleDetail(db, row.id);
  });

  app.put('/api/schedules/:id', editor, async (request): Promise<ScheduleDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    getSchedule(db, id);
    const input = normalizeInput(scheduleInputSchema.parse(request.body));
    db.update(schedules)
      .set({ ...scheduleValues(input, channelName(db, input.channelId)), updatedAt: Date.now() })
      .where(eq(schedules.id, id))
      .run();
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'schedule',
      entityId: id,
      details: input,
    });
    changed([id]);
    return scheduleDetail(db, id);
  });

  app.delete('/api/schedules/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getSchedule(db, id);
    db.delete(schedules).where(eq(schedules.id, id)).run();
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'schedule',
      entityId: id,
      details: { name: row.name },
    });
    changed([id]);
    return reply.status(204).send();
  });

  app.post('/api/schedules/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const { selection, action } = schedulesBulkSchema.parse(request.body);
    const today = todayIn(getTimezone(db));
    const ids = resolveSelection(selection, (f, limit) =>
      db
        .select({ id: schedules.id })
        .from(schedules)
        .where(whereFor(schedulesListQuerySchema.parse(f), today))
        .limit(limit)
        .all()
        .map((r) => r.id),
    );
    let affected = 0;
    if (ids.length) {
      affected =
        action.type === 'delete'
          ? db.delete(schedules).where(inArray(schedules.id, ids)).run().changes
          : db
              .update(schedules)
              .set({ isEnabled: action.type === 'enable', updatedAt: Date.now() })
              .where(inArray(schedules.id, ids))
              .run().changes;
    }
    audit(db, {
      userId: me.id,
      action: 'bulk',
      entity: 'schedule',
      details: { action: action.type, ids },
    });
    changed();
    return { affected, skipped: [] };
  });

  /** Cosa va in onda su uno schermo giorno per giorno (per il calendario). */
  app.get('/api/screens/:id/timeline', viewer, async (request): Promise<TimelineSegment[]> => {
    const { id } = idParams.parse(request.params);
    const q = timelineQuerySchema.parse(request.query);
    const screen = db.select().from(screens).where(eq(screens.id, id)).get();
    if (!screen) throw new AppError('NOT_FOUND', 'Schermo non trovato');
    const tz = getTimezone(db);
    const rules = db.select().from(schedules).where(eq(schedules.screenId, id)).all();
    return computeTimeline(
      zonedDayStart(q.from, tz),
      zonedDayStart(q.to, tz, true),
      tz,
      rules.map(toRule),
      screen.defaultChannelId,
    );
  });

  /** Prossimi cambi di canale su tutti gli schermi (per la dashboard). */
  app.get('/api/schedules/upcoming', viewer, async (request): Promise<UpcomingChangeDto[]> => {
    const { hours } = z
      .object({ hours: z.coerce.number().int().min(1).max(168).default(24) })
      .parse(request.query);
    const tz = getTimezone(db);
    const now = Date.now();
    const end = now + hours * 3_600_000;
    const channelNames = new Map(
      db
        .select({ id: channels.id, name: channels.name })
        .from(channels)
        .all()
        .map((c) => [c.id, c.name]),
    );
    const names = new Map(
      db
        .select({ id: schedules.id, name: schedules.name })
        .from(schedules)
        .all()
        .map((s) => [s.id, s.name]),
    );
    const out: UpcomingChangeDto[] = [];
    for (const screen of db.select().from(screens).all()) {
      const rules = rulesForScreen(db, screen.id, tz);
      if (!rules.length) continue;
      const segs = computeTimeline(now, end, tz, rules, screen.defaultChannelId);
      for (const seg of segs.slice(1)) {
        out.push({
          screen: { id: screen.id, name: screen.name },
          at: seg.from,
          channel: seg.channelId
            ? { id: seg.channelId, name: channelNames.get(seg.channelId) ?? '' }
            : null,
          scheduleName: seg.scheduleId ? names.get(seg.scheduleId) || null : null,
        });
      }
    }
    return out.sort((a, b) => a.at - b.at).slice(0, 50);
  });
}
