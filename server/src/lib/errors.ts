import type { ApiErrorBody, ErrorCode } from '@lookatme/shared';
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

/** Errore applicativo: viene serializzato nel formato standard dell'API. */
export class AppError extends Error {
  readonly statusCode: number;

  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = STATUS_BY_CODE[code];
  }
}

export const notFound = (message = 'Risorsa non trovata') => new AppError('NOT_FOUND', message);

function body(code: ErrorCode, message: string, details?: unknown): ApiErrorBody {
  return { error: details === undefined ? { code, message } : { code, message, details } };
}

/** Errori di validazione zod → `{ campo: [messaggi] }`. */
function zodDetails(err: ZodError): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const issue of err.issues) {
    const key = issue.path.join('.') || '_';
    (out[key] ??= []).push(issue.message);
  }
  return out;
}

export function registerErrorHandling(app: FastifyInstance): void {
  app.setErrorHandler((err: FastifyError | Error, request, reply) => {
    if (err instanceof AppError) {
      return reply.status(err.statusCode).send(body(err.code, err.message, err.details));
    }
    if (err instanceof ZodError) {
      return reply.status(400).send(body('VALIDATION_ERROR', 'Dati non validi', zodDetails(err)));
    }

    const fe = err as FastifyError;
    if (fe.validation) {
      return reply.status(400).send(body('VALIDATION_ERROR', 'Dati non validi', fe.validation));
    }
    if (fe.code === 'FST_ERR_CTP_BODY_TOO_LARGE' || fe.statusCode === 413) {
      return reply.status(413).send(body('PAYLOAD_TOO_LARGE', 'File o richiesta troppo grande'));
    }
    if (fe.statusCode === 429) {
      return reply.status(429).send(body('RATE_LIMITED', 'Troppe richieste, riprova più tardi'));
    }
    if (fe.statusCode && fe.statusCode >= 400 && fe.statusCode < 500) {
      return reply.status(fe.statusCode).send(body('VALIDATION_ERROR', fe.message));
    }

    request.log.error({ err }, 'Errore non gestito');
    return reply.status(500).send(body('INTERNAL_ERROR', 'Errore interno del server'));
  });
}

export function apiNotFoundBody(method: string, url: string): ApiErrorBody {
  return body('NOT_FOUND', `Endpoint non trovato: ${method} ${url}`);
}
