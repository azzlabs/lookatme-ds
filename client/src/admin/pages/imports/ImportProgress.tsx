import {
  FINISHED_IMPORT_STATUSES,
  IMPORT_STATUS_LABELS,
  type ImportDto,
  type ImportStatus,
} from '@lookatme/shared';
import { Badge, type Tone } from '../../../ui/Feedback.js';
import { ProgressBar } from '../../../ui/Upload.js';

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
  return <Badge tone={STATUS_TONE[status]}>{IMPORT_STATUS_LABELS[status]}</Badge>;
}

/** Barra e testo di avanzamento ("Pagina 12 di 40"). */
export function ImportProgress({
  imp,
}: {
  imp: Pick<ImportDto, 'kind' | 'status' | 'totalItems' | 'processedItems' | 'failedItems'>;
}) {
  const done = imp.processedItems + imp.failedItems;
  const finished = FINISHED_IMPORT_STATUSES.includes(imp.status);
  const unit = imp.kind === 'pdf' ? 'Pagina' : 'Immagine';
  const text =
    imp.status === 'queued'
      ? 'In attesa di elaborazione…'
      : imp.status === 'processing' && imp.totalItems === 0
        ? 'Lettura del documento…'
        : finished
          ? `${imp.processedItems} slide create${imp.failedItems ? `, ${imp.failedItems} errori` : ''}`
          : `${unit} ${Math.min(done + 1, imp.totalItems)} di ${imp.totalItems}`;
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
        label="Avanzamento importazione"
      />
    </div>
  );
}
