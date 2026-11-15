import type { FieldValues, Path, UseFormSetError } from 'react-hook-form';
import { ApiClientError } from './api.js';

/**
 * Riporta sui campi del form gli errori di validazione del server
 * (`details: { campo: [messaggi] }`). Restituisce il messaggio generale
 * da mostrare se l'errore non riguarda campi specifici.
 */
export function applyServerErrors<T extends FieldValues>(
  err: unknown,
  setError: UseFormSetError<T>,
  fields: readonly Path<T>[],
): string | null {
  if (!(err instanceof ApiClientError)) return 'Errore imprevisto';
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
  return err instanceof ApiClientError ? err.message : 'Errore imprevisto';
}
