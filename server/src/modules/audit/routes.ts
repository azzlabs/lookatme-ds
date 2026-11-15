import { auditListQuerySchema, zonedDayStart, type AuditEntryDto } from '@lookatme/shared';
import { and, count, eq, gte, inArray, lt, sql } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../../context.js';
import { auditLog, users } from '../../db/schema.js';
import { requireRole } from '../../lib/auth.js';
import { listResponse, orderBy, pageOffset, searchConditionRaw } from '../../lib/list.js';
import { getTimezone } from '../../lib/settings.js';

export function auditRoutes(app: FastifyInstance, { db }: AppContext): void {
  app.get('/api/audit-log', { preHandler: requireRole('admin') }, async (request) => {
    const q = auditListQuerySchema.parse(request.query);
    const tz = getTimezone(db);

    const searchable = sql`coalesce(${auditLog.action}, '') || ' ' || coalesce(${auditLog.entity}, '') || ' ' || coalesce(${auditLog.details}, '')`;
    const where = and(
      searchConditionRaw(searchable, q.q),
      q.userId ? eq(auditLog.userId, q.userId) : undefined,
      q.action?.length ? inArray(auditLog.action, q.action) : undefined,
      q.entity ? eq(auditLog.entity, q.entity) : undefined,
      q.from ? gte(auditLog.createdAt, zonedDayStart(q.from, tz)) : undefined,
      q.to ? lt(auditLog.createdAt, zonedDayStart(q.to, tz, true)) : undefined,
    );

    const rows = db
      .select({ entry: auditLog, userName: users.name })
      .from(auditLog)
      .leftJoin(users, eq(users.id, auditLog.userId))
      .where(where)
      .orderBy(...orderBy({ createdAt: auditLog.createdAt }, q.sort, q.order, auditLog.id))
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(auditLog).where(where).get()?.n ?? 0;

    const items: AuditEntryDto[] = rows.map(({ entry, userName }) => ({
      id: entry.id,
      createdAt: entry.createdAt,
      userId: entry.userId,
      userName,
      action: entry.action,
      entity: entry.entity,
      entityId: entry.entityId,
      details: entry.details,
    }));
    return listResponse(items, total, q);
  });
}
