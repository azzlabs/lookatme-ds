import { z } from 'zod';

/** Error codes returned by the API (see specs/03-server-api.md). */
export const ERROR_CODES = [
  'VALIDATION_ERROR',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'IN_USE',
  'PAYLOAD_TOO_LARGE',
  'RATE_LIMITED',
  'INTERNAL_ERROR',
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const apiErrorSchema = z.object({
  error: z.object({
    code: z.enum(ERROR_CODES),
    message: z.string(),
    details: z.unknown().optional(),
  }),
});

export type ApiErrorBody = z.infer<typeof apiErrorSchema>;

/** Page sizes allowed for all lists. */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Parameters common to all lists: pagination, search, sorting.
 * Each list extends this schema with its own filters and narrows `sort`
 * to the allowed fields via `listQuerySchema(['name', 'createdAt'])`.
 */
export function listQuerySchema<const T extends readonly [string, ...string[]]>(
  sortFields: T,
  {
    defaultSort = sortFields[0],
    defaultOrder = 'asc',
  }: { defaultSort?: T[number]; defaultOrder?: 'asc' | 'desc' } = {},
) {
  return z.object({
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce
      .number()
      .int()
      .refine((n) => (PAGE_SIZES as readonly number[]).includes(n), {
        message: `pageSize deve essere uno tra ${PAGE_SIZES.join(', ')}`,
      })
      .default(DEFAULT_PAGE_SIZE),
    q: z.string().trim().max(200).optional(),
    sort: z.enum(sortFields).default(defaultSort),
    order: z.enum(['asc', 'desc']).default(defaultOrder),
  });
}

/** Boolean query string parameter: `active=true`. */
export const boolParam = z.enum(['true', 'false']).transform((v) => v === 'true');

/** `YYYY-MM-DD` date. */
export const dateParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida (AAAA-MM-GG)');

export const MAX_BULK_ITEMS = 5000;

const idsSchema = z.array(z.number().int().positive());

/**
 * Selection for bulk actions (see specs/03-server-api.md#bulk-actions):
 * explicit ids, or "all results" of the list's filters (same parameters as
 * the query string) minus some excluded ids.
 */
export const bulkSelectionSchema = z.union([
  z.object({ ids: idsSchema.min(1).max(MAX_BULK_ITEMS) }),
  z.object({
    filter: z.record(z.string(), z.string()),
    excludeIds: idsSchema.max(MAX_BULK_ITEMS).default([]),
  }),
]);

export type BulkSelection = z.input<typeof bulkSelectionSchema>;

export interface BulkResult {
  affected: number;
  skipped: { id: number; reason: string }[];
}

/** Comma-separated multiple values in the query string: `type=image,video`. */
export function csvParam<T extends z.ZodType<unknown, string>>(item: T) {
  return z
    .string()
    .transform((s) =>
      s
        .split(',')
        .map((v) => v.trim())
        .filter(Boolean),
    )
    .pipe(z.array(item));
}

export interface ListResponse<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}
