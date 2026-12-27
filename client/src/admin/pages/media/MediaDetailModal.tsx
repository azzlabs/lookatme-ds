import { type MediaDetailDto } from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert } from '../../../ui/Feedback.js';
import { Input } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { useToast } from '../../../ui/Toast.js';
import { formatBytes, formatDuration, t } from '../../../lib/i18n.js';

export function MediaDetailModal({
  mediaId,
  onClose,
}: {
  mediaId: number | null;
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const [name, setName] = useState<string | null>(null);

  const query = useQuery({
    queryKey: ['media', 'detail', mediaId],
    queryFn: () => apiFetch<MediaDetailDto>(`/api/media/${mediaId}`),
    enabled: mediaId !== null,
  });
  const m = query.data;

  const rename = useMutation({
    mutationFn: (originalName: string) =>
      apiFetch<MediaDetailDto>(`/api/media/${mediaId}`, {
        method: 'PATCH',
        body: { originalName },
      }),
    onSuccess: () => {
      setName(null);
      toast.success(t('media.renamed'));
      return qc.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/media/${mediaId}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast.success(t('media.deleted'));
      onClose();
      return qc.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const close = () => {
    setName(null);
    onClose();
  };

  return (
    <Modal
      open={mediaId !== null}
      onClose={close}
      title={m?.originalName ?? 'Media'}
      size="lg"
      footer={
        m && (
          <>
            <a href={m.url} download={m.originalName} className="mr-auto">
              <Button variant="light" icon={Download} tabIndex={-1}>
                {t('media.download')}
              </Button>
            </a>
            {canEdit && (
              <Button
                variant="danger"
                icon={Trash2}
                disabled={m.usageCount > 0}
                title={m.usageCount > 0 ? t('errors.media.inUse') : undefined}
                loading={remove.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: t('media.deleteTitle'),
                      message: t('media.deleteMessage', { name: m.originalName }),
                      confirmLabel: t('common.delete'),
                      variant: 'danger',
                    })
                  )
                    remove.mutate();
                }}
              >
                {t('common.delete')}
              </Button>
            )}
            <Button variant="secondary" onClick={close}>
              {t('common.close')}
            </Button>
          </>
        )
      }
    >
      {!m ? (
        <div className="flex justify-center py-12">
          <Spinner />
        </div>
      ) : (
        <div className="grid gap-6 md:grid-cols-[3fr_2fr]">
          <div className="flex items-center justify-center overflow-hidden rounded-default bg-gray-900">
            {m.kind === 'video' ? (
              <video src={m.url} controls muted className="max-h-[50vh] w-full" />
            ) : (
              <img src={m.url} alt="" className="max-h-[50vh] w-full object-contain" />
            )}
          </div>
          <div className="min-w-0 text-sm">
            {canEdit && (
              <form
                className="mb-4 flex gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  if (name?.trim()) rename.mutate(name.trim());
                }}
              >
                <Input
                  aria-label={t('media.fileName')}
                  value={name ?? m.originalName}
                  onChange={(e) => setName(e.target.value)}
                  className="text-sm"
                />
                <Button
                  type="submit"
                  size="sm"
                  variant="info"
                  disabled={name === null || !name.trim()}
                  loading={rename.isPending}
                >
                  {t('tagsPage.rename')}
                </Button>
              </form>
            )}
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
              <dt className="text-gray-500">{t('fields.type')}</dt>
              <dd>
                {t(`mediaKinds.${m.kind}`)} ({m.mime})
              </dd>
              <dt className="text-gray-500">{t('media.dimensions')}</dt>
              <dd>{m.width && m.height ? `${m.width} × ${m.height} px` : '—'}</dd>
              {m.kind === 'video' && (
                <>
                  <dt className="text-gray-500">{t('fields.duration')}</dt>
                  <dd>{m.durationMs ? formatDuration(m.durationMs) : t('media.notAvailable')}</dd>
                </>
              )}
              <dt className="text-gray-500">{t('media.size')}</dt>
              <dd>{formatBytes(m.sizeBytes)}</dd>
              <dt className="text-gray-500">{t('media.uploadedAt')}</dt>
              <dd>{formatDateTime(m.createdAt, tz)}</dd>
            </dl>
            <h6 className="mt-4 mb-2 font-bold text-gray-800">{t('media.usedIn')}</h6>
            {m.usedBy.length === 0 ? (
              <p className="text-gray-500">{t('media.noSlides')}</p>
            ) : (
              <ul className="space-y-1">
                {m.usedBy.map((s) => (
                  <li key={s.id}>
                    <Link to={`/admin/slides/${s.id}`} className="text-primary hover:underline">
                      {s.name}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
            {m.usageCount > 0 && canEdit && (
              <Alert tone="info" className="mt-4 mb-0">
                {t('media.removeFirst')}
              </Alert>
            )}
          </div>
        </div>
      )}
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
    </Modal>
  );
}
