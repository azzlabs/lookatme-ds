import {
  IMAGE_ACCEPT,
  type ListResponse,
  type MediaDto,
  type MediaKind,
  type UploadedMediaDto,
} from '@lookatme/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Images } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { cn } from '../../../lib/cn.js';
import { Button } from '../../../ui/Button.js';
import { Pagination, SearchInput } from '../../../ui/DataList.js';
import { EmptyState } from '../../../ui/Feedback.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { Dropzone, UploadList } from '../../../ui/Upload.js';
import { MediaThumb } from './MediaThumb.js';
import { useMediaUpload } from './useMediaUpload.js';
import { t } from '../../../lib/i18n.js';

/** Dialog to choose a media item of a given type, with the option to upload new ones. */
export function MediaPicker({
  open,
  kind,
  onClose,
  onPick,
}: {
  open: boolean;
  kind: MediaKind;
  onClose: () => void;
  onPick: (media: MediaDto) => void;
}) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const qs = new URLSearchParams({
    kind,
    page: String(page),
    pageSize: String(pageSize),
    sort: 'createdAt',
    order: 'desc',
    ...(q ? { q } : {}),
  }).toString();
  const query = useQuery({
    queryKey: ['media', 'picker', qs],
    queryFn: () => apiFetch<ListResponse<MediaDto>>(`/api/media?${qs}`),
    enabled: open,
    placeholderData: keepPreviousData,
  });

  const pickUploaded = (m: UploadedMediaDto) => {
    if (m.kind === kind) {
      onPick(m);
      onClose();
    }
  };
  const uploader = useMediaUpload(pickUploaded);
  const items = query.data?.items ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={kind === 'image' ? t('validation.chooseImage') : t('validation.chooseVideo')}
      footer={
        <Button variant="secondary" onClick={onClose}>
          {t('common.cancel')}
        </Button>
      }
    >
      <Dropzone
        compact
        multiple={false}
        accept={kind === 'image' ? IMAGE_ACCEPT : 'video/mp4,video/webm'}
        title={kind === 'image' ? t('media.uploadNewImage') : t('media.uploadNewVideo')}
        onFiles={(files) => void uploader.upload(files)}
      />
      <UploadList items={uploader.items} />
      <div className="mt-4 mb-3">
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            setPage(1);
          }}
          placeholder={t('media.searchLibrary')}
        />
      </div>
      {query.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Images} title={t('media.noneFound')} />
      ) : (
        <ul
          className={cn(
            'grid grid-cols-3 gap-3 sm:grid-cols-4 md:grid-cols-5',
            query.isFetching && 'opacity-60',
          )}
        >
          {items.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(m);
                  onClose();
                }}
                className="block w-full overflow-hidden rounded-default border border-border text-left hover:border-primary hover:ring-2 hover:ring-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <MediaThumb media={m} className="aspect-[4/3]" />
                <div className="truncate px-2 py-1 text-xs text-gray-800" title={m.originalName}>
                  {m.originalName}
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
      {(query.data?.total ?? 0) > pageSize && (
        <div className="mt-4">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={query.data!.total}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              setPage(1);
            }}
          />
        </div>
      )}
    </Modal>
  );
}
