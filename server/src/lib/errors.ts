import {
  createTranslator,
  DEFAULT_LANGUAGE,
  isTranslationKey,
  translate,
  TranslatableError,
  zodIssueMessage,
  type ApiErrorBody,
  type ErrorCode,
  type Language,
  type TranslationKey,
  type TranslationParams,
  type Translator,
} from '@lookatme/shared';
import type { FastifyError, FastifyInstance } from 'fastify';
import { ZodError } from 'zod';

const STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION_ERROR: 400,
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  IN_USE: 409,
  PAYLOAD_TOO_LARGE: 413,
  RATE_LIMITED: 429,
  INTERNAL_ERROR: 500,
};

/**
 * Application error: serialized in the API's standard format. The message is a translation
 * key, translated into the request's language; `message` holds the English text (for logs).
 * String values in `details` that are translation keys (e.g. per-field messages) are
 * translated too, with the same `params`.
 */
export class AppError extends Error {
  readonly statusCode: number;

  constructor(
    readonly code: ErrorCode,
    readonly key: TranslationKey,
    readonly details?: unknown,
    readonly params?: TranslationParams,
  ) {
    super(translate(DEFAULT_LANGUAGE, key, params));
    this.name = 'AppError';
    this.statusCode = STATUS_BY_CODE[code];
  }
}

export const notFound = (key: TranslationKey = 'errors.notFound') => new AppError('NOT_FOUND', key);

/** Translates the keys found in `details` (strings, arrays and nested objects). */
function translateDetails(value: unknown, t: Translator, params?: TranslationParams): unknown {
  if (typeof value === 'string') return isTranslationKey(value) ? t(value, params) : value;
  if (Array.isArray(value)) return value.map((v) => translateDetails(v, t, params));
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, translateDetails(v, t, params)]),
    );
  }
  return value;
}

function body(code: ErrorCode, message: string, details?: unknown): ApiErrorBody {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

/** zod validation errors → `{ field: [messages] }`, translated. */
function zodDetails(err: ZodError, t: Translator): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    (out[key] ??= []).push(zodIssueMessage(issue as never, t));
  }
  return out;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    const t = createTranslator(request.lang ?? DEFAULT_LANGUAGE);
    if (err instanceof AppError) {
      return reply
        .status(err.statusCode)
        .send(body(err.code, t(err.key, err.params), translateDetails(err.details, t, err.params)));
    }
    if (err instanceof TranslatableError) {
      return reply.status(400).send(body('VALIDATION_ERROR', t(err.key, err.params)));
    }
    if (err instanceof ZodError) {
      return reply
        .status(400)
        .send(body('VALIDATION_ERROR', t('errors.invalidData'), zodDetails(err, t)));
    }

    const fe = err as FastifyError;
    if (fe.validation) {
      return reply
        .status(400)
        .send(body('VALIDATION_ERROR', t('errors.invalidData'), fe.validation));
    }
    if (fe.code === 'FST_ERR_CTP_BODY_TOO_LARGE' || fe.statusCode === 413) {
      return reply.status(413).send(body('PAYLOAD_TOO_LARGE', t('errors.payloadTooLarge')));
    }
    if (fe.statusCode === 429) {
      return reply.status(429).send(body('RATE_LIMITED', t('errors.tooManyRequests')));
    }
    if (fe.statusCode && fe.statusCode >= 400 && fe.statusCode < 500) {
      return reply.status(fe.statusCode).send(body('VALIDATION_ERROR', fe.message));
    }

    request.log.error({ err }, 'Unhandled error');
    return reply.status(500).send(body('INTERNAL_ERROR', t('errors.internal')));
  });
}

export function apiNotFoundBody(method: string, url: string, lang: Language): ApiErrorBody {
  return body('NOT_FOUND', translate(lang, 'errors.endpointNotFound', { method, url }));
}
