import {
  SLIDE_TYPES,
  type ListResponse,
  type SlideDto,
  type TagWithCountDto,
} from '@lookatme/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Check, Layers } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { FilterMenu, Pagination, SearchInput } from '../../../ui/DataList.js';
import { Alert, EmptyState } from '../../../ui/Feedback.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { SlideThumb } from '../slides/slideUi.js';
import { t } from '../../../lib/i18n.js';

const MAX_ADD = 2000;

/** Choosing slides from the library (also "all those matching the filter", e.g. a tag). */
export function SlidePickerModal({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (slides: SlideDto[]) => void;
}) {
  const [q, setQ] = useState('');
  const [types, setTypes] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(25);
  const [picked, setPicked] = useState<Map<number, SlideDto>>(new Map());
  const [loadingAll, setLoadingAll] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const filter = new URLSearchParams({
    ...(q ? { q } : {}),
    ...(types.length ? { type: types.join(',') } : {}),
    ...(tags.length ? { tags: tags.join(',') } : {}),
    sort: 'updatedAt',
    order: 'desc',
  });
  const qs = `${filter}&page=${page}&pageSize=${pageSize}`;
  const query = useQuery({
    queryKey: ['slides', 'picker', qs],
    queryFn: () => apiFetch<ListResponse<SlideDto>>(`/api/slides?${qs}`),
    enabled: open,
    placeholderData: keepPreviousData,
  });
  const tagList = useQuery({
    queryKey: ['tags', 'sidebar'],
    queryFn: () =>
      apiFetch<ListResponse<TagWithCountDto>>('/api/tags?sort=slideCount&order=desc&pageSize=50'),
    enabled: open,
  });

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const resetPage = () => setPage(1);

  const toggle = (s: SlideDto) =>
    setPicked((m) => {
      const next = new Map(m);
      if (next.has(s.id)) next.delete(s.id);
      else next.set(s.id, s);
      return next;
    });

  const close = () => {
    setPicked(new Map());
    setError(null);
    onClose();
  };

  /** All slides of the current filter, in list order. */
  const addAll = async () => {
    setLoadingAll(true);
    setError(null);
    try {
      const out: SlideDto[] = [];
      for (let p = 1; out.length < Math.min(total, MAX_ADD); p++) {
        const res = await apiFetch<ListResponse<SlideDto>>(
          `/api/slides?${filter}&page=${p}&pageSize=100`,
        );
        out.push(...res.items);
        if (res.items.length < 100) break;
      }
      onAdd(out.slice(0, MAX_ADD));
      close();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoadingAll(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={close}
      size="lg"
      title={t('slidePicker.title')}
      footer={
        <>
          {(q || types.length > 0 || tags.length > 0) && total > 0 && (
            <Button
              variant="light"
              className="mr-auto"
              loading={loadingAll}
              onClick={() => void addAll()}
            >
              {t('slidePicker.addAllFiltered', { count: Math.min(total, MAX_ADD) })}
            </Button>
          )}
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            disabled={!picked.size}
            onClick={() => {
              onAdd([...picked.values()]);
              close();
            }}
          >
            {picked.size
              ? t('slidePicker.addSelected', { count: picked.size })
              : t('slidePicker.add')}
          </Button>
        </>
      }
    >
      {error && <Alert tone="danger">{error}</Alert>}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <SearchInput
          value={q}
          onChange={(v) => {
            setQ(v);
            resetPage();
          }}
          placeholder={t('slidePicker.search')}
        />
        <FilterMenu
          label={t('fields.type')}
          options={SLIDE_TYPES.map((type) => ({ value: type, label: t(`slideTypes.${type}`) }))}
          values={types}
          onChange={(v) => {
            setTypes(v);
            resetPage();
          }}
        />
        <FilterMenu
          label={t('fields.tag')}
          options={(tagList.data?.items ?? []).map((t) => ({
            value: String(t.id),
            label: `${t.name} (${t.slideCount})`,
          }))}
          values={tags}
          onChange={(v) => {
            setTags(v);
            resetPage();
          }}
        />
      </div>
      {query.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <EmptyState icon={Layers} title={t('slidePicker.noneFound')} />
      ) : (
        <ul
          className={cn(
            'grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4',
            query.isFetching && 'opacity-60',
          )}
        >
          {items.map((s) => {
            const on = picked.has(s.id);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggle(s)}
                  className={cn(
                    'relative block w-full overflow-hidden rounded-default border text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
                    on
                      ? 'border-primary ring-2 ring-primary/40'
                      : 'border-border hover:border-gray-400',
                  )}
                >
                  <SlideThumb slide={s} />
                  <div className="truncate px-2 py-1 text-xs text-gray-800" title={s.name}>
                    {s.name}
                  </div>
                  {on && (
                    <span className="absolute top-1.5 right-1.5 flex size-5 items-center justify-center rounded-full bg-primary text-white">
                      <Check className="size-3.5" aria-hidden />
                    </span>
                  )}
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {total > pageSize && (
        <div className="mt-4">
          <Pagination
            page={page}
            pageSize={pageSize}
            total={total}
            onPage={setPage}
            onPageSize={(s) => {
              setPageSize(s);
              resetPage();
            }}
          />
        </div>
      )}
    </Modal>
  );
}
