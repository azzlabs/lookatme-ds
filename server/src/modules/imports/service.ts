import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { ImportDto } from '@lookatme/shared';
import { count, eq, inArray } from 'drizzle-orm';
import type { Config } from '../../config.js';
import type { Db } from '../../db/index.js';
import { imports, slides, tags, users } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { toTagDto } from '../tags/service.js';

export type ImportRow = typeof imports.$inferSelect;

/** Separator between the sequence number and the original name in stored files. */
export const FILE_SEP = '__';

export const importDir = (config: Config, id: number) => path.join(config.importsDir, String(id));

export function originalNameOf(storedName: string): string {
  const i = storedName.indexOf(FILE_SEP);
  return i === -1 ? storedName : storedName.slice(i + FILE_SEP.length);
}

export function getImport(db: Db, id: number): ImportRow {
  const row = db.select().from(imports).where(eq(imports.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Importazione non trovata');
  return row;
}

/** DTO with tag, author and number of created slides (several imports in few queries). */
export function toImportDtos(db: Db, rows: ImportRow[]): ImportDto[] {
  if (!rows.length) return [];
  const tagIds = [...new Set(rows.map((r) => r.tagId).filter((x): x is number => x !== null))];
  const userIds = [...new Set(rows.map((r) => r.createdBy).filter((x): x is number => x !== null))];
  const tagMap = new Map(
    (tagIds.length ? db.select().from(tags).where(inArray(tags.id, tagIds)).all() : []).map((t) => [
      t.id,
      toTagDto(t),
    ]),
  );
  const userMap = new Map(
    (userIds.length
      ? db
          .select({ id: users.id, name: users.name })
          .from(users)
          .where(inArray(users.id, userIds))
          .all()
      : []
    ).map((u) => [u.id, u]),
  );
  const counts = new Map(
    db
      .select({ importId: slides.importId, n: count() })
      .from(slides)
      .where(
        inArray(
          slides.importId,
          rows.map((r) => r.id),
        ),
      )
      .groupBy(slides.importId)
      .all()
      .map((r) => [r.importId, r.n]),
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    name: r.name,
    status: r.status,
    tag: r.tagId ? (tagMap.get(r.tagId) ?? null) : null,
    options: r.options,
    totalItems: r.totalItems,
    processedItems: r.processedItems,
    failedItems: r.failedItems,
    errors: r.errors,
    slideCount: counts.get(r.id) ?? 0,
    createdBy: r.createdBy ? (userMap.get(r.createdBy) ?? null) : null,
    createdAt: r.createdAt,
    startedAt: r.startedAt,
    finishedAt: r.finishedAt,
  }));
}

export function toImportDto(db: Db, row: ImportRow): ImportDto {
  return toImportDtos(db, [row])[0]!;
}

export async function removeImportDir(config: Config, id: number): Promise<void> {
  await rm(importDir(config, id), { recursive: true, force: true });
}
