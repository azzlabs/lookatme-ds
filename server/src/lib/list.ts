import {
  MAX_BULK_ITEMS,
  type BulkSelection,
  type ListResponse,
  bulkSelectionSchema,
} from '@lookatme/shared';
import { asc, desc, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { AppError } from './errors.js';

/** Escapes LIKE's special characters (`%`, `_`, `\`). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Text search condition on an already normalized `search_text` column:
 * case- and accent-insensitive.
 */
export function searchCondition(column: AnyColumn | SQL, q: string | undefined): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return sql`${column} LIKE '%' || normalize(${escapeLike(term)}) || '%' ESCAPE '\\'`;
}

/** Like `searchCondition`, but normalizing the column on the fly (for non-indexed columns). */
export function searchConditionRaw(
  column: AnyColumn | SQL,
  q: string | undefined,
): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return sql`normalize(${column}) LIKE '%' || normalize(${escapeLike(term)}) || '%' ESCAPE '\\'`;
}

/**
 * ORDER BY from a whitelist of columns; `id` as the secondary criterion
 * for stable pagination.
 */
export function orderBy<K extends string>(
  columns: Record<K, AnyColumn | SQL>,
  sort: K,
  order: 'asc' | 'desc',
  idColumn: AnyColumn,
): SQL[] {
  const dir = order === 'desc' ? desc : asc;
  return [dir(columns[sort]), dir(idColumn)];
}

export function pageOffset(q: { page: number; pageSize: number }) {
  return { limit: q.pageSize, offset: (q.page - 1) * q.pageSize };
}

export function listResponse<T>(
  items: T[],
  total: number,
  q: { page: number; pageSize: number },
): ListResponse<T> {
  return { items, total, page: q.page, pageSize: q.pageSize };
}

/**
 * Resolves a bulk selection into a list of ids.
 * `idsForFilter` receives the list parameters (same format as the query string)
 * and returns the matching ids, at most `limit`.
 */
export function resolveSelection(
  selection: BulkSelection,
  idsForFilter: (filter: Record<string, string>, limit: number) => number[],
): number[] {
  const parsed = bulkSelectionSchema.parse(selection);
  if ('ids' in parsed) return [...new Set(parsed.ids)];

  const ids = idsForFilter(parsed.filter, MAX_BULK_ITEMS + 1);
  const excluded = new Set(parsed.excludeIds);
  const result = ids.filter((id) => !excluded.has(id));
  if (result.length > MAX_BULK_ITEMS) {
    throw new AppError(
      'VALIDATION_ERROR',
      `Troppi elementi selezionati: massimo ${MAX_BULK_ITEMS} per operazione`,
    );
  }
  return result;
}
