import {
  createTagSchema,
  mergeTagSchema,
  tagsBulkSchema,
  tagsListQuerySchema,
  updateTagSchema,
  type BulkResult,
  type TagDto,
  type TagsListQuery,
  type TagWithCountDto,
} from '@lookatme/shared';
import { and, count, eq, sql, type SQL } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { slideTags, tags } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requestT, requireRole } from '../../lib/auth.js';
import { isUniqueViolation } from '../../lib/dbErrors.js';
import { AppError } from '../../lib/errors.js';
import { escapeLike, listResponse, orderBy, pageOffset, resolveSelection } from '../../lib/list.js';
import {
  findTagByName,
  getTag,
  mergeTag,
  refreshSlideSearchText,
  slideIdsWithTag,
  toTagDto,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

const slideCountSql = sql<number>`(SELECT count(*) FROM ${slideTags} WHERE ${slideTags.tagId} = ${tags.id})`;

function nameCondition(q: string | undefined): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return sql`normalize(${tags.name}) LIKE '%' || normalize(${escapeLike(term)}) || '%' ESCAPE '\\'`;
}

function whereFor(q: TagsListQuery): SQL | undefined {
  return and(nameCondition(q.q), q.unused ? sql`${slideCountSql} = 0` : undefined);
}

function conflict(name: string): AppError {
  return new AppError('CONFLICT', 'errors.tags.exists', { name: ['errors.nameInUse'] }, { name });
}

export function tagsRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, realtime } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  app.get('/api/tags', viewer, async (request) => {
    const q = tagsListQuerySchema.parse(request.query);
    const where = whereFor(q);
    const rows = db
      .select({ tag: tags, slideCount: slideCountSql })
      .from(tags)
      .where(where)
      .orderBy(
        ...orderBy(
          { name: sql`lower(${tags.name})`, slideCount: slideCountSql, createdAt: tags.createdAt },
          q.sort,
          q.order,
          tags.id,
        ),
      )
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(tags).where(where).get()?.n ?? 0;
    const items: TagWithCountDto[] = rows.map((r) => ({
      ...toTagDto(r.tag),
      slideCount: r.slideCount,
      createdAt: r.tag.createdAt,
    }));
    return listResponse(items, total, q);
  });

  app.get('/api/tags/suggest', viewer, async (request): Promise<TagDto[]> => {
    const { q } = z.object({ q: z.string().trim().max(50).default('') }).parse(request.query);
    return db
      .select()
      .from(tags)
      .where(nameCondition(q))
      .orderBy(sql`lower(${tags.name})`)
      .limit(10)
      .all()
      .map(toTagDto);
  });

  app.post('/api/tags', editor, async (request, reply): Promise<TagDto> => {
    const me = currentUser(request);
    const input = createTagSchema.parse(request.body);
    if (findTagByName(db, input.name)) throw conflict(input.name);
    const row = db
      .insert(tags)
      .values({ name: input.name, color: input.color ?? null, createdBy: me.id })
      .returning()
      .get();
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'tag',
      entityId: row.id,
      details: { name: row.name },
    });
    realtime.dataChanged('tags');
    reply.status(201);
    return toTagDto(row);
  });

  app.patch('/api/tags/:id', editor, async (request): Promise<TagDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = updateTagSchema.parse(request.body);
    const tag = getTag(db, id);
    if (input.name) {
      const other = findTagByName(db, input.name);
      if (other && other.id !== id) throw conflict(input.name);
    }
    let updated;
    try {
      updated = db.transaction((tx) => {
        const row = tx
          .update(tags)
          .set({
            ...(input.name ? { name: input.name } : {}),
            ...(input.color !== undefined ? { color: input.color } : {}),
            updatedAt: Date.now(),
          })
          .where(eq(tags.id, id))
          .returning()
          .get();
        if (input.name && input.name !== tag.name)
          refreshSlideSearchText(tx, slideIdsWithTag(tx, id));
        return row!;
      });
    } catch (err) {
      if (isUniqueViolation(err)) throw conflict(input.name ?? tag.name);
      throw err;
    }
    audit(db, { userId: me.id, action: 'update', entity: 'tag', entityId: id, details: input });
    realtime.dataChanged('tags');
    realtime.dataChanged('slides');
    return toTagDto(updated);
  });

  app.post('/api/tags/:id/merge', editor, async (request): Promise<TagDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { intoTagId } = mergeTagSchema.parse(request.body);
    const from = getTag(db, id);
    const into = getTag(db, intoTagId);
    db.transaction((tx) => refreshSlideSearchText(tx, mergeTag(tx, id, intoTagId)));
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'tag',
      entityId: intoTagId,
      details: { merged: from.name, into: into.name },
    });
    realtime.dataChanged('tags');
    realtime.dataChanged('slides');
    return toTagDto(into);
  });

  app.delete('/api/tags/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const tag = getTag(db, id);
    db.transaction((tx) => {
      const slideIds = slideIdsWithTag(tx, id);
      tx.delete(tags).where(eq(tags.id, id)).run();
      refreshSlideSearchText(tx, slideIds);
    });
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'tag',
      entityId: id,
      details: { name: tag.name },
    });
    realtime.dataChanged('tags');
    realtime.dataChanged('slides');
    return reply.status(204).send();
  });

  app.post('/api/tags/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const t = requestT(request);
    const { selection, action } = tagsBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (filter, limit) => {
      const q = tagsListQuerySchema.parse(filter);
      return db
        .select({ id: tags.id })
        .from(tags)
        .where(whereFor(q))
        .limit(limit)
        .all()
        .map((r) => r.id);
    });

    const skipped: BulkResult['skipped'] = [];
    let affected = 0;
    db.transaction((tx) => {
      const touched = new Set<number>();
      if (action.type === 'merge') getTag(tx, action.intoTagId);
      for (const id of ids) {
        if (action.type === 'merge') {
          if (id === action.intoTagId) {
            skipped.push({ id, reason: t('errors.tags.isTarget') });
            continue;
          }
          for (const s of mergeTag(tx, id, action.intoTagId)) touched.add(s);
        } else {
          for (const s of slideIdsWithTag(tx, id)) touched.add(s);
          tx.delete(tags).where(eq(tags.id, id)).run();
        }
        affected++;
      }
      refreshSlideSearchText(tx, [...touched]);
    });

    audit(db, { userId: me.id, action: 'bulk', entity: 'tag', details: { action, ids } });
    realtime.dataChanged('tags');
    realtime.dataChanged('slides');
    return { affected, skipped };
  });
}
