import { apiErrorSchema, type ErrorCode } from '@lookatme/shared';
import { getLanguage, t } from './i18n.js';

/** Error returned by the API, with code and details in the standard format. */
export class ApiClientError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiClientError';
  }
}

export async function parseErrorResponse(res: Response): Promise<ApiClientError> {
  try {
    const parsed = apiErrorSchema.safeParse(await res.json());
    if (parsed.success) {
      const { code, message, details } = parsed.data.error;
      return new ApiClientError(res.status, code, message, details);
    }
  } catch {
    // non-JSON body: use the generic message below
  }
  return new ApiClientError(
    res.status,
    'INTERNAL_ERROR',
    t('errors.unexpected', { status: res.status }),
  );
}

/** `fetch` to the API: JSON in and out, errors as `ApiClientError`. */
export async function apiFetch<T>(
  path: string,
  init: Omit<RequestInit, 'body'> & { body?: unknown } = {},
  fetchImpl: typeof fetch = fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  headers.set('Accept-Language', getLanguage());
  headers.set('X-Requested-With', 'lookatme');
  let body: BodyInit | undefined;
  if (init.body instanceof FormData) {
    body = init.body;
  } else if (init.body !== undefined) {
    headers.set('Content-Type', 'application/json');
    body = JSON.stringify(init.body);
  }

  let res: Response;
  try {
    res = await fetchImpl(path, { ...init, headers, body, credentials: 'same-origin' });
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', t('errors.network'));
  }

  if (!res.ok) throw await parseErrorResponse(res);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
