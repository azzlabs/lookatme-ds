import {
  mediaBulkSchema,
  mediaListQuerySchema,
  updateMediaSchema,
  type BulkResult,
  type UploadedMediaDto,
} from '@lookatme/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { normalizeSearchText } from '../../db/index.js';
import { media, slideMedia } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requestT, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { listResponse, resolveSelection } from '../../lib/list.js';
import { removeQuietly } from '../../lib/files.js';
import { saveUploads } from '../../lib/upload.js';
import {
  deleteMediaRows,
  getMedia,
  getMediaDetail,
  ingestFile,
  listMedia,
  mediaIdsForFilter,
  mediaUsedBy,
  toMediaDto,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function mediaRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, config, realtime } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  app.get('/api/media', viewer, async (request) => {
    const q = mediaListQuerySchema.parse(request.query);
    const { items, total } = listMedia(db, q);
    return listResponse(items, total, q);
  });

  app.get('/api/media/:id', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return getMediaDetail(db, id);
  });

  /** Upload of one or more files: creates media only (slides are created separately or by imports). */
  app.post('/api/media', editor, async (request, reply): Promise<UploadedMediaDto[]> => {
    const me = currentUser(request);
    const uploads = await saveUploads(request, config.tmpDir);
    const results: UploadedMediaDto[] = [];
    try {
      for (const [i, u] of uploads.entries()) {
        const { row, duplicate } = await ingestFile(db, config, u.tmpFile, u.originalName, {
          userId: me.id,
        });
        uploads[i] = { ...u, tmpFile: '' };
        results.push({ ...toMediaDto(row), duplicate });
      }
    } finally {
      await Promise.all(uploads.map((u) => removeQuietly(u.tmpFile || null)));
    }
    const created = results.filter((r) => !r.duplicate);
    if (created.length) {
      audit(db, {
        userId: me.id,
        action: 'create',
        entity: 'media',
        details: { ids: created.map((r) => r.id), names: created.map((r) => r.originalName) },
      });
      realtime.dataChanged('media');
    }
    reply.status(201);
    return results;
  });

  app.patch('/api/media/:id', editor, async (request) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { originalName } = updateMediaSchema.parse(request.body);
    getMedia(db, id);
    db.update(media)
      .set({ originalName, searchText: normalizeSearchText(originalName), updatedAt: Date.now() })
      .where(eq(media.id, id))
      .run();
    audit(db, {
      userId: me.id,
      action: 'update',
      entity: 'media',
      entityId: id,
      details: { originalName },
    });
    realtime.dataChanged('media', [id]);
    return getMediaDetail(db, id);
  });

  app.delete('/api/media/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const row = getMedia(db, id);
    const usedBy = mediaUsedBy(db, id);
    if (usedBy.length) {
      throw new AppError('IN_USE', 'errors.media.inUse', { usedBy });
    }
    await deleteMediaRows(db, config, [row]);
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'media',
      entityId: id,
      details: { name: row.originalName },
    });
    realtime.dataChanged('media', [id]);
    return reply.status(204).send();
  });

  app.post('/api/media/bulk', editor, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const t = requestT(request);
    const { selection } = mediaBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (f, limit) => mediaIdsForFilter(db, f, limit));
    if (!ids.length) return { affected: 0, skipped: [] };

    const rows = db.select().from(media).where(inArray(media.id, ids)).all();
    const used = new Set(
      db
        .select({ id: slideMedia.mediaId })
        .from(slideMedia)
        .where(inArray(slideMedia.mediaId, ids))
        .all()
        .map((r) => r.id),
    );
    const deletable = rows.filter((r) => !used.has(r.id));
    const skipped = rows
      .filter((r) => used.has(r.id))
      .map((r) => ({ id: r.id, reason: t('errors.media.inUseNamed', { name: r.originalName }) }));

    await deleteMediaRows(db, config, deletable);
    audit(db, {
      userId: me.id,
      action: 'bulk',
      entity: 'media',
      details: {
        action: 'delete',
        ids: deletable.map((r) => r.id),
        skipped: skipped.map((s) => s.id),
      },
    });
    realtime.dataChanged('media');
    return { affected: deletable.length, skipped };
  });
}
