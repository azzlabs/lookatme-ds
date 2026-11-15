import {
  formatBytes,
  formatDuration,
  MEDIA_ACCEPT,
  MEDIA_KIND_LABELS,
  MEDIA_KINDS,
  type BulkResult,
  type MediaDto,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Images, Trash2, Upload } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { Can, useCan } from '../../../lib/auth.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button } from '../../../ui/Button.js';
import { Card, CardBody } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import {
  BulkActionBar,
  chipsFromParams,
  DataList,
  FilterChips,
  FilterMenu,
  Pagination,
  SearchInput,
  SelectRowCheckbox,
  SelectPageCheckbox,
  type FilterOption,
} from '../../../ui/DataList.js';
import { Alert, Badge, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Select } from '../../../ui/Form.js';
import { useToast } from '../../../ui/Toast.js';
import { Dropzone, UploadList } from '../../../ui/Upload.js';
import { MediaDetailModal } from './MediaDetailModal.js';
import { MediaThumb } from './MediaThumb.js';
import { useMediaUpload } from './useMediaUpload.js';

const DEFAULTS = { sort: 'createdAt', order: 'desc', filterKeys: ['kind', 'inUse'] } as const;
const KIND_OPTIONS: FilterOption[] = MEDIA_KINDS.map((k) => ({
  value: k,
  label: MEDIA_KIND_LABELS[k],
}));
const USE_OPTIONS: FilterOption[] = [
  { value: 'true', label: 'In uso' },
  { value: 'false', label: 'Non usati' },
];
const SORTS = [
  { value: 'createdAt:desc', label: 'Più recenti' },
  { value: 'createdAt:asc', label: 'Meno recenti' },
  { value: 'name:asc', label: 'Nome (A-Z)' },
  { value: 'name:desc', label: 'Nome (Z-A)' },
  { value: 'sizeBytes:desc', label: 'Più pesanti' },
  { value: 'sizeBytes:asc', label: 'Più leggeri' },
];

export function MediaPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = useCan('editor');
  const { list, query, items, total, selection, refreshing } = useDataList<MediaDto>(
    'media',
    '/api/media',
    DEFAULTS,
  );
  const uploader = useMediaUpload();
  const [showUpload, setShowUpload] = useState(false);
  const [detailId, setDetailId] = useState<number | null>(null);

  const bulkDelete = useMutation({
    mutationFn: () =>
      apiFetch<BulkResult>('/api/media/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action: { type: 'delete' } },
      }),
    onSuccess: (res) => {
      toast.success(
        `${res.affected} media eliminati${res.skipped.length ? `, ${res.skipped.length} saltati perché in uso` : ''}`,
      );
      selection.clear();
      return qc.invalidateQueries({ queryKey: ['media'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    kind: { name: 'Tipo', options: KIND_OPTIONS },
    inUse: { name: 'Utilizzo', options: USE_OPTIONS },
  });
  const sortValue = `${list.state.sort}:${list.state.order}`;

  return (
    <>
      <PageHeading
        title="Media"
        actions={
          <Can role="editor">
            <Button icon={Upload} split onClick={() => setShowUpload((s) => !s)}>
              Carica file
            </Button>
          </Can>
        }
      />

      {showUpload && canEdit && (
        <Card>
          <CardBody>
            <Dropzone
              accept={MEDIA_ACCEPT}
              onFiles={(files) => void uploader.upload(files)}
              hint="Immagini (JPEG, PNG, WebP, GIF, SVG) e video (MP4, WebM)"
            />
            <UploadList items={uploader.items} />
          </CardBody>
        </Card>
      )}

      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}

      <DataList
        loading={refreshing}
        toolbar={
          <>
            <SearchInput value={list.state.q} onChange={list.setQ} placeholder="Cerca per nome" />
            <FilterMenu
              label="Tipo"
              options={KIND_OPTIONS}
              values={list.state.filters.kind ?? []}
              onChange={(v) => list.setFilter('kind', v)}
            />
            <FilterMenu
              label="Utilizzo"
              single
              options={USE_OPTIONS}
              values={list.state.filters.inUse ?? []}
              onChange={(v) => list.setFilter('inUse', v)}
            />
            <div className="ml-auto flex items-center gap-2 text-sm">
              {canEdit && items.length > 0 && <SelectPageCheckbox selection={selection} />}
              <Select
                aria-label="Ordina per"
                value={SORTS.some((s) => s.value === sortValue) ? sortValue : 'createdAt:desc'}
                onChange={(e) => {
                  const [sort, order] = e.target.value.split(':') as [string, 'asc' | 'desc'];
                  list.setSort(sort, order);
                }}
                className="w-auto py-1 text-sm"
              >
                {SORTS.map((s) => (
                  <option key={s.value} value={s.value}>
                    {s.label}
                  </option>
                ))}
              </Select>
            </div>
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} noun={['media', 'media']}>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                loading={bulkDelete.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: 'Eliminare i media selezionati?',
                      message: `${selection.count} media verranno eliminati definitivamente. Quelli usati da slide verranno saltati.`,
                      confirmLabel: 'Elimina',
                      variant: 'danger',
                    })
                  )
                    bulkDelete.mutate();
                }}
              >
                Elimina
              </Button>
            </BulkActionBar>
          )
        }
        footer={
          total > 0 && (
            <Pagination
              page={list.state.page}
              pageSize={list.state.pageSize}
              total={total}
              onPage={list.setPage}
              onPageSize={list.setPageSize}
            />
          )
        }
      >
        {query.isPending ? (
          <div className="h-40" />
        ) : items.length === 0 ? (
          <EmptyState
            icon={Images}
            title={list.hasFilters ? 'Nessun media per questi filtri' : 'Nessun media caricato'}
            action={
              list.hasFilters ? (
                <Button variant="link" onClick={list.clearFilters}>
                  Azzera filtri
                </Button>
              ) : (
                canEdit && (
                  <Button icon={Upload} onClick={() => setShowUpload(true)}>
                    Carica file
                  </Button>
                )
              )
            }
          />
        ) : (
          <ul className="grid grid-cols-2 gap-4 p-5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">
            {items.map((m) => {
              const selected = selection.isSelected(m.id);
              return (
                <li
                  key={m.id}
                  className={cn(
                    'group relative overflow-hidden rounded-default border bg-white transition-shadow hover:shadow-card',
                    selected ? 'border-primary ring-2 ring-primary/40' : 'border-border',
                  )}
                >
                  <button
                    type="button"
                    className="block w-full text-left"
                    onClick={() => setDetailId(m.id)}
                  >
                    <MediaThumb media={m} className="aspect-[4/3]" />
                    <div className="px-2 py-1.5">
                      <div className="truncate text-sm text-gray-800" title={m.originalName}>
                        {m.originalName}
                      </div>
                      <div className="flex items-center justify-between gap-1 text-xs text-gray-500">
                        <span>
                          {m.width && m.height
                            ? `${m.width}×${m.height}`
                            : MEDIA_KIND_LABELS[m.kind]}
                          {m.durationMs ? ` · ${formatDuration(m.durationMs)}` : ''}
                        </span>
                        <span>{formatBytes(m.sizeBytes)}</span>
                      </div>
                    </div>
                  </button>
                  {canEdit && (
                    <div
                      className={cn(
                        'absolute top-2 left-2 rounded bg-white/90 p-1 shadow-sm',
                        !selected &&
                          !selection.count &&
                          'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                      )}
                    >
                      <SelectRowCheckbox selection={selection} id={m.id} label={m.originalName} />
                    </div>
                  )}
                  {m.usageCount > 0 && (
                    <Badge tone="success" className="absolute top-2 right-2">
                      In uso
                    </Badge>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </DataList>

      <MediaDetailModal mediaId={detailId} onClose={() => setDetailId(null)} />
    </>
  );
}
