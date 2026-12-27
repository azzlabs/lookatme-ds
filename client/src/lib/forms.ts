import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiClientError } from './api.js';
import { t } from './i18n.js';

/**
 * Maps the server's validation errors onto the form fields
 * (`details: { field: [messages] }`). Returns the general message
 * to show if the error doesn't concern specific fields.
 */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (!(err instanceof ApiClientError)) return t('errors.unexpectedShort');
  const details = err.details;
  let matched = false;
  if (details && typeof details === 'object' && !Array.isArray(details)) {
    for (const [key, messages] of Object.entries(details as Record<string, unknown>)) {
      if (!fields.includes(key as Path<T>)) continue;
      const message = Array.isArray(messages) ? String(messages[0]) : String(messages);
      setError(key as Path<T>, { type: 'server', message });
      matched = true;
    }
  }
  return matched ? null : err.message;
}

export function errorMessage(err: unknown): string {
  return err instanceof ApiClientError ? err.message : t('errors.unexpectedShort');
}
