import { FINISHED_IMPORT_STATUSES, type ImportDto, type ImportStatus } from '@lookatme/shared';
import { Badge, type Tone } from '../../../ui/Feedback.js';
import { ProgressBar } from '../../../ui/Upload.js';
import { t } from '../../../lib/i18n.js';

const STATUS_TONE: Record<ImportStatus, Tone> = {
  uploading: 'info',
  queued: 'secondary',
  processing: 'primary',
  completed: 'success',
  completed_with_errors: 'warning',
  failed: 'danger',
  cancelled: 'light',
};

export function ImportStatusBadge({ status }: { status: ImportStatus }) {
  return <Badge tone={STATUS_TONE[status]}>{t(`importStatus.${status}`)}</Badge>;
}

/** Progress bar and text ("Page 12 of 40"). */
export function ImportProgress({
  imp,
}: {
  imp: Pick<ImportDto, 'kind' | 'status' | 'totalItems' | 'processedItems' | 'failedItems'>;
}) {
  const done = imp.processedItems + imp.failedItems;
  const finished = FINISHED_IMPORT_STATUSES.includes(imp.status);
  const progress = { n: Math.min(done + 1, imp.totalItems), total: imp.totalItems };
  const text =
    imp.status === 'queued'
      ? t('importsPage.waiting')
      : imp.status === 'processing' && imp.totalItems === 0
        ? t('importsPage.reading')
        : finished
          ? imp.failedItems
            ? t('importsPage.createdWithErrors', {
                count: imp.processedItems,
                errors: imp.failedItems,
              })
            : t('importsPage.created', { count: imp.processedItems })
          : imp.kind === 'pdf'
            ? t('importsPage.pageProgress', progress)
            : t('importsPage.imageProgress', progress);
  const tone =
    imp.status === 'failed'
      ? 'danger'
      : imp.status === 'completed_with_errors'
        ? 'warning'
        : imp.status === 'completed'
          ? 'success'
          : 'primary';
  return (
    <div>
      <div className="mb-1 flex items-center justify-between text-sm">
        <span className="text-gray-800">{text}</span>
        {imp.totalItems > 0 && (
          <span className="text-gray-500">{Math.round((done / imp.totalItems) * 100)}%</span>
        )}
      </div>
      <ProgressBar
        value={imp.totalItems ? done / imp.totalItems : finished ? 1 : 0}
        tone={tone}
        label={t('importsPage.progressLabel')}
      />
    </div>
  );
}
