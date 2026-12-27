import { FINISHED_IMPORT_STATUSES, type ImportDto } from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Layers, Trash2, X } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button, ButtonLink } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { Alert, PageHeading } from '../../../ui/Feedback.js';
import { Checkbox } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { TagBadge } from '../../../ui/Tags.js';
import { useToast } from '../../../ui/Toast.js';
import { importErrorText } from './importErrors.js';
import { ImportProgress, ImportStatusBadge } from './ImportProgress.js';
import { formatDuration, t } from '../../../lib/i18n.js';

export function ImportDetailPage() {
  const { id } = useParams();
  const importId = Number(id);
  const tz = useTimezone();
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const canEdit = useCan('editor');
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleteContent, setDeleteContent] = useState(false);

  const query = useQuery({
    queryKey: ['import', importId],
    queryFn: () => apiFetch<ImportDto>(`/api/imports/${importId}`),
  });
  const cancel = useMutation({
    mutationFn: () => apiFetch<ImportDto>(`/api/imports/${importId}/cancel`, { method: 'POST' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['import', importId] }),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () =>
      apiFetch<void>(`/api/imports/${importId}?deleteContent=${deleteContent}`, {
        method: 'DELETE',
      }),
    onSuccess: () => {
      toast.success(t('importsPage.deleted'));
      void qc.invalidateQueries({ queryKey: ['imports'] });
      void navigate('/admin/imports', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  if (query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  const imp = query.data;
  const finished = FINISHED_IMPORT_STATUSES.includes(imp.status);
  const o = imp.options;

  return (
    <>
      <PageHeading
        title={imp.name}
        actions={
          <>
            <ButtonLink to="/admin/imports" variant="light" icon={ArrowLeft}>
              {t('nav.imports')}
            </ButtonLink>
            {imp.slideCount > 0 && (
              <ButtonLink to={`/admin/slides?importId=${imp.id}`} icon={Layers}>
                Vedi le {imp.slideCount} slide
              </ButtonLink>
            )}
            {canEdit && !finished && imp.status !== 'uploading' && (
              <Button
                variant="warning"
                icon={X}
                loading={cancel.isPending}
                onClick={() => cancel.mutate()}
              >
                {t('common.cancel')}
              </Button>
            )}
            {canEdit && (finished || imp.status === 'uploading') && (
              <Button variant="danger" icon={Trash2} onClick={() => setDeleteOpen(true)}>
                {t('common.delete')}
              </Button>
            )}
          </>
        }
      />
      <div className="grid gap-x-6 lg:grid-cols-2">
        <Card>
          <CardHeader
            title={t('fields.status')}
            actions={<ImportStatusBadge status={imp.status} />}
          />
          <CardBody>
            <ImportProgress imp={imp} />
            {imp.errors.length > 0 && (
              <>
                <h6 className="mt-5 mb-2 font-bold text-gray-800">
                  {t('importsPage.errors', { count: imp.errors.length })}
                </h6>
                <ul className="max-h-72 overflow-y-auto rounded-default border border-border text-sm">
                  {imp.errors.map((e, i) => (
                    <li key={i} className="border-b border-border px-3 py-1.5 last:border-0">
                      <strong className="text-gray-800">{importErrorText(e).item}:</strong>{' '}
                      {importErrorText(e).message}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </CardBody>
        </Card>
        <Card>
          <CardHeader title={t('audit.details')} />
          <CardBody>
            <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              <dt className="text-gray-500">{t('fields.type')}</dt>
              <dd>{t(`importKinds.${imp.kind}`)}</dd>
              <dt className="text-gray-500">{t('fields.tag')}</dt>
              <dd>{imp.tag ? <TagBadge tag={imp.tag} /> : '—'}</dd>
              <dt className="text-gray-500">{t('importsPage.slideName')}</dt>
              <dd className="font-mono">{o.slideNamePattern}</dd>
              <dt className="text-gray-500">{t('fields.duration')}</dt>
              <dd>{formatDuration(o.durationMs)}</dd>
              <dt className="text-gray-500">{t('widgetFields.fit')}</dt>
              <dd>
                {t(`fits.${o.fit}`)}, {t('importsPage.background')}{' '}
                <span className="font-mono">{o.background}</span>
              </dd>
              {o.pdf && (
                <>
                  <dt className="text-gray-500">{t('importsPage.pagesLabel')}</dt>
                  <dd>{o.pdf.pages || t('importsPage.allPages')}</dd>
                  <dt className="text-gray-500">{t('importsPage.box')}</dt>
                  <dd>
                    {o.pdf.targetWidth} × {o.pdf.targetHeight}
                    {o.pdf.quality === 'high' ? ` ${t('importsPage.highQualityNote')}` : ''}
                  </dd>
                </>
              )}
              <dt className="text-gray-500">{t('importsPage.author')}</dt>
              <dd>{imp.createdBy?.name ?? '—'}</dd>
              <dt className="text-gray-500">{t('importsPage.createdAt')}</dt>
              <dd>{formatDateTime(imp.createdAt, tz)}</dd>
              <dt className="text-gray-500">{t('importsPage.finishedAt')}</dt>
              <dd>{formatDateTime(imp.finishedAt, tz)}</dd>
            </dl>
          </CardBody>
        </Card>
      </div>

      <Modal
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        title={t('importsPage.deleteTitle')}
        footer={
          <>
            <Button variant="secondary" onClick={() => setDeleteOpen(false)}>
              {t('common.cancel')}
            </Button>
            <Button variant="danger" loading={remove.isPending} onClick={() => remove.mutate()}>
              {t('common.delete')}
            </Button>
          </>
        }
      >
        <p className="mb-4">{t('importsPage.deleteMessage')}</p>
        <Checkbox
          label={t('importsPage.deleteContent', { count: imp.slideCount })}
          checked={deleteContent}
          onChange={(e) => setDeleteContent(e.target.checked)}
        />
      </Modal>
    </>
  );
}
