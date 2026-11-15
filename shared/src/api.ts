import { z } from 'zod';

/** Codici di errore restituiti dall'API (vedi specs/03-api-server.md). */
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

/** Dimensioni di pagina ammesse per tutte le liste. */
export const PAGE_SIZES = [10, 25, 50, 100] as const;
export const DEFAULT_PAGE_SIZE = 25;

/**
 * Parametri comuni a tutte le liste: paginazione, ricerca, ordinamento.
 * Ogni lista estende questo schema con i propri filtri e restringe `sort`
 * ai campi ammessi tramite `listQuerySchema(['name', 'createdAt'])`.
 */
export function listQuerySchema<const T extends readonly [string, ...string[]]>(
  sortFields: T,
  defaultSort: T[number] = sortFields[0],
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
    order: z.enum(['asc', 'desc']).default('asc'),
  });
}

/** Valori multipli separati da virgola in query string: `type=image,video`. */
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
