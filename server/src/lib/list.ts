import {
  MAX_BULK_ITEMS,
  type BulkSelection,
  type ListResponse,
  bulkSelectionSchema,
} from '@lookatme/shared';
import { asc, desc, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { AppError } from './errors.js';

/** Escape dei caratteri speciali di LIKE (`%`, `_`, `\`). */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/**
 * Condizione di ricerca testuale su una colonna `search_text` già normalizzata:
 * senza distinzione di maiuscole e accenti.
 */
export function searchCondition(column: AnyColumn | SQL, q: string | undefined): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return sql`${column} LIKE '%' || normalize(${escapeLike(term)}) || '%' ESCAPE '\\'`;
}

/** Come `searchCondition`, ma normalizzando la colonna al volo (per colonne non indicizzate). */
export function searchConditionRaw(
  column: AnyColumn | SQL,
  q: string | undefined,
): SQL | undefined {
  const term = q?.trim();
  if (!term) return undefined;
  return sql`normalize(${column}) LIKE '%' || normalize(${escapeLike(term)}) || '%' ESCAPE '\\'`;
}

/**
 * ORDER BY da una whitelist di colonne; `id` come criterio secondario
 * per una paginazione stabile.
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
 * Risolve una selezione bulk in una lista di id.
 * `idsForFilter` riceve i parametri della lista (stesso formato della query string)
 * e restituisce gli id corrispondenti, al massimo `limit`.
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
