import { mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import {
  createImportSchema,
  importsListQuerySchema,
  naturalCompare,
  startImportSchema,
  type ImportDto,
} from '@lookatme/shared';
import { and, count, eq, inArray, notInArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { fileTypeFromFile } from 'file-type';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { normalizeSearchText } from '../../db/index.js';
import { imports, media, slideMedia, slides, tags } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { detectMediaType, moveFile, removeQuietly } from '../../lib/files.js';
import { listResponse, orderBy, pageOffset, searchCondition } from '../../lib/list.js';
import { saveUploads } from '../../lib/upload.js';
import { deleteMediaRows } from '../media/service.js';
import { ensureTag } from '../tags/service.js';
import {
  FILE_SEP,
  getImport,
  importDir,
  originalNameOf,
  removeImportDir,
  toImportDto,
  toImportDtos,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function importsRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, config, realtime, importRunner } = ctx;
  const viewer = { preHandler: requireRole('viewer') };
  const editor = { preHandler: requireRole('editor') };

  app.get('/api/imports', viewer, async (request) => {
    const q = importsListQuerySchema.parse(request.query);
    const where = and(
      searchCondition(imports.searchText, q.q),
      q.kind?.length ? inArray(imports.kind, q.kind) : undefined,
      q.status?.length ? inArray(imports.status, q.status) : undefined,
      q.createdBy ? eq(imports.createdBy, q.createdBy) : undefined,
    );
    const rows = db
      .select()
      .from(imports)
      .where(where)
      .orderBy(
        ...orderBy(
          { createdAt: imports.createdAt, name: imports.name, status: imports.status },
          q.sort,
          q.order,
          imports.id,
        ),
      )
      .limit(pageOffset(q).limit)
      .offset(pageOffset(q).offset)
      .all();
    const total = db.select({ n: count() }).from(imports).where(where).get()?.n ?? 0;
    return listResponse(toImportDtos(db, rows), total, q);
  });

  app.get('/api/imports/:id', viewer, async (request) => {
    const { id } = idParams.parse(request.params);
    return toImportDto(db, getImport(db, id));
  });

  app.post('/api/imports', editor, async (request, reply): Promise<ImportDto> => {
    const me = currentUser(request);
    const input = createImportSchema.parse(request.body);
    const options = {
      ...input.options,
      pdf:
        input.kind === 'pdf'
          ? (input.options.pdf ?? createImportSchema.shape.options.shape.pdf.unwrap().parse({}))
          : undefined,
    };
    if (options.extraTagIds.length) {
      const found = db
        .select({ id: tags.id })
        .from(tags)
        .where(inArray(tags.id, options.extraTagIds))
        .all();
      options.extraTagIds = found.map((t) => t.id);
    }
    const row = db.transaction((tx) => {
      const tag = ensureTag(tx, options.tagName, me.id);
      return tx
        .insert(imports)
        .values({
          kind: input.kind,
          name: input.name,
          status: 'uploading',
          tagId: tag.id,
          options,
          searchText: normalizeSearchText(input.name),
          createdBy: me.id,
        })
        .returning()
        .get();
    });
    await mkdir(importDir(config, row.id), { recursive: true });
    realtime.dataChanged('tags');
    reply.status(201);
    return toImportDto(db, row);
  });

  /** Caricamento dei file (anche in più richieste). Il tipo viene controllato subito. */
  app.post('/api/imports/:id/files', editor, async (request, reply) => {
    const { id } = idParams.parse(request.params);
    const row = getImport(db, id);
    if (row.status !== 'uploading') {
      throw new AppError('CONFLICT', "L'importazione non accetta più file");
    }
    const dir = importDir(config, id);
    await mkdir(dir, { recursive: true });
    const existing = await readdir(dir);
    const uploads = await saveUploads(request, config.tmpDir);
    try {
      if (row.kind === 'pdf') {
        if (existing.length || uploads.length > 1) {
          throw new AppError('VALIDATION_ERROR', "Un'importazione PDF accetta un solo file");
        }
        const type = await fileTypeFromFile(uploads[0]!.tmpFile);
        if (type?.mime !== 'application/pdf') {
          throw new AppError('VALIDATION_ERROR', `"${uploads[0]!.originalName}" non è un PDF`);
        }
      } else {
        if (existing.length + uploads.length > config.importMaxFiles) {
          throw new AppError(
            'VALIDATION_ERROR',
            `Troppi file: il massimo per importazione è ${config.importMaxFiles}`,
          );
        }
        for (const u of uploads) {
          if ((await detectMediaType(u.tmpFile))?.kind !== 'image') {
            throw new AppError(
              'VALIDATION_ERROR',
              `"${u.originalName}" non è un'immagine supportata`,
            );
          }
        }
      }
      let seq = existing.length;
      for (const u of uploads) {
        seq++;
        await moveFile(
          u.tmpFile,
          path.join(dir, `${String(seq).padStart(5, '0')}${FILE_SEP}${u.originalName}`),
        );
      }
    } finally {
      await Promise.all(uploads.map((u) => removeQuietly(u.tmpFile)));
    }
    reply.status(201);
    return { files: existing.length + uploads.length };
  });

  app.post('/api/imports/:id/start', editor, async (request): Promise<ImportDto> => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { order } = startImportSchema.parse(request.body ?? {});
    const row = getImport(db, id);
    if (row.status !== 'uploading')
      throw new AppError('CONFLICT', "L'importazione è già stata avviata");
    const files = await readdir(importDir(config, id)).catch(() => [] as string[]);
    if (!files.length) throw new AppError('VALIDATION_ERROR', 'Nessun file caricato');

    // Ordine scelto dall'utente (nomi originali), altrimenti ordine naturale dei nomi.
    const byName = (a: string, b: string) => naturalCompare(originalNameOf(a), originalNameOf(b));
    let fileOrder = [...files].sort(byName);
    if (order?.length) {
      const pos = new Map(order.map((n, i) => [n, i]));
      fileOrder = [...files].sort(
        (a, b) =>
          (pos.get(originalNameOf(a)) ?? Infinity) - (pos.get(originalNameOf(b)) ?? Infinity) ||
          byName(a, b),
      );
    }
    const updated = db
      .update(imports)
      .set({
        status: 'queued',
        fileOrder: row.kind === 'images' ? fileOrder : null,
        totalItems: row.kind === 'images' ? fileOrder.length : 0,
      })
      .where(eq(imports.id, id))
      .returning()
      .get()!;
    audit(db, {
      userId: me.id,
      action: 'import',
      entity: 'import',
      entityId: id,
      details: { kind: row.kind, name: row.name, files: files.length },
    });
    importRunner.enqueue(id);
    realtime.dataChanged('imports');
    return toImportDto(db, updated);
  });

  app.post('/api/imports/:id/cancel', editor, async (request): Promise<ImportDto> => {
    const { id } = idParams.parse(request.params);
    const row = getImport(db, id);
    if (row.status === 'uploading') {
      db.update(imports)
        .set({ status: 'cancelled', finishedAt: Date.now() })
        .where(eq(imports.id, id))
        .run();
      await removeImportDir(config, id);
      realtime.dataChanged('imports');
    } else if (row.status === 'queued' || row.status === 'processing') {
      importRunner.requestCancel(id);
    }
    return toImportDto(db, getImport(db, id));
  });

  app.delete('/api/imports/:id', editor, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const { deleteContent } = z
      .object({ deleteContent: z.enum(['true', 'false']).default('false') })
      .parse(request.query);
    const row = getImport(db, id);
    if (row.status === 'queued' || row.status === 'processing') {
      throw new AppError('CONFLICT', "Annulla l'importazione prima di eliminarla");
    }

    let deletedSlides = 0;
    let deletedMedia = 0;
    if (deleteContent === 'true') {
      // Da M3: le slide usate in canali o composizioni verranno saltate.
      deletedSlides = db.delete(slides).where(eq(slides.importId, id)).run().changes;
      const unused = db
        .select()
        .from(media)
        .where(
          and(
            eq(media.importId, id),
            notInArray(media.id, db.select({ id: slideMedia.mediaId }).from(slideMedia)),
          ),
        )
        .all();
      await deleteMediaRows(db, config, unused);
      deletedMedia = unused.length;
    }
    db.delete(imports).where(eq(imports.id, id)).run();
    await removeImportDir(config, id);
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'import',
      entityId: id,
      details: { name: row.name, deletedSlides, deletedMedia },
    });
    realtime.dataChanged('imports');
    if (deleteContent === 'true') {
      realtime.dataChanged('slides');
      realtime.dataChanged('media');
      realtime.dataChanged('tags');
    }
    return reply.status(204).send();
  });
}
