import { apiErrorSchema } from '@lookatme/shared';
import { ApiClientError } from './api.js';

/**
 * Upload multipart con avanzamento (fetch non espone il progresso dell'upload).
 * `onProgress` riceve un valore tra 0 e 1.
 */
export function uploadFiles<T>(
  url: string,
  files: File[],
  onProgress?: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<T> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const form = new FormData();
    for (const f of files) form.append('files', f, f.name);

    xhr.open('POST', url);
    xhr.setRequestHeader('X-Requested-With', 'lookatme');
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.responseType = 'json';
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress?.(e.loaded / e.total);
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress?.(1);
        resolve(xhr.response as T);
        return;
      }
      const parsed = apiErrorSchema.safeParse(xhr.response);
      reject(
        parsed.success
          ? new ApiClientError(
              xhr.status,
              parsed.data.error.code,
              parsed.data.error.message,
              parsed.data.error.details,
            )
          : new ApiClientError(
              xhr.status,
              xhr.status === 413 ? 'PAYLOAD_TOO_LARGE' : 'INTERNAL_ERROR',
              xhr.status === 413 ? 'File troppo grande' : `Errore del server (HTTP ${xhr.status})`,
            ),
      );
    };
    xhr.onerror = () =>
      reject(new ApiClientError(0, 'NETWORK_ERROR', 'Impossibile contattare il server'));
    xhr.onabort = () => reject(new ApiClientError(0, 'NETWORK_ERROR', 'Caricamento annullato'));
    signal?.addEventListener('abort', () => xhr.abort());
    xhr.send(form);
  });
}

/** Esegue `task` su tutti gli elementi con al massimo `limit` operazioni in parallelo. */
export async function runWithConcurrency<T>(
  items: T[],
  limit: number,
  task: (item: T, index: number) => Promise<void>,
): Promise<void> {
  let next = 0;
  const workers = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) {
      const i = next++;
      await task(items[i]!, i);
    }
  });
  await Promise.all(workers);
}
