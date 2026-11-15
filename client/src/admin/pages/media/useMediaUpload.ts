import type { UploadedMediaDto } from '@lookatme/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useCallback, useState } from 'react';
import { errorMessage } from '../../../lib/forms.js';
import { runWithConcurrency, uploadFiles } from '../../../lib/upload.js';
import type { UploadItem } from '../../../ui/Upload.js';

let seq = 0;

/** Coda di caricamento dei media: un file per richiesta, 3 in parallelo, con avanzamento. */
export function useMediaUpload(onUploaded?: (media: UploadedMediaDto) => void) {
  const qc = useQueryClient();
  const [items, setItems] = useState<UploadItem[]>([]);
  const [busy, setBusy] = useState(false);

  const patch = (key: string, p: Partial<UploadItem>) =>
    setItems((list) => list.map((it) => (it.key === key ? { ...it, ...p } : it)));

  const upload = useCallback(
    async (files: File[]) => {
      const added: UploadItem[] = files.map((file) => ({
        key: `u${++seq}`,
        file,
        progress: 0,
        status: 'pending',
      }));
      setItems((list) => [
        ...list.filter((i) => i.status !== 'done' && i.status !== 'duplicate'),
        ...added,
      ]);
      setBusy(true);
      await runWithConcurrency(added, 3, async (it) => {
        patch(it.key, { status: 'uploading' });
        try {
          const [m] = await uploadFiles<UploadedMediaDto[]>('/api/media', [it.file], (p) =>
            patch(it.key, { progress: p }),
          );
          patch(it.key, { status: m!.duplicate ? 'duplicate' : 'done', progress: 1 });
          onUploaded?.(m!);
        } catch (err) {
          patch(it.key, { status: 'error', error: errorMessage(err) });
        }
      });
      setBusy(false);
      void qc.invalidateQueries({ queryKey: ['media'] });
    },
    [qc, onUploaded],
  );

  const clear = () =>
    setItems((list) => list.filter((i) => i.status === 'uploading' || i.status === 'pending'));

  return { items, busy, upload, clear };
}
