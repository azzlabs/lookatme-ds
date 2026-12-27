import {
  SLIDE_TYPES,
  type BulkResult,
  type ListResponse,
  type SlideDto,
  type SlidesBulkAction,
  type TagWithCountDto,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ChevronDown,
  Clock,
  Copy,
  FileUp,
  LayoutGrid,
  Layers,
  List,
  Paintbrush,
  Plus,
  Tags as TagsIcon,
  Trash2,
  Tv,
} from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { Can, useCan, useTimezone } from '../../../lib/auth.js';
import { cn } from '../../../lib/cn.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { useLocalState } from '../../../lib/useLocalState.js';
import { Button } from '../../../ui/Button.js';
import { useConfirm } from '../../../ui/Confirm.js';
import {
  BulkActionBar,
  chipsFromParams,
  DataList,
  FilterChips,
  FilterMenu,
  Pagination,
  SearchInput,
  SelectPageCheckbox,
  SelectRowCheckbox,
  type FilterOption,
} from '../../../ui/DataList.js';
import { Dropdown, DropdownItem } from '../../../ui/Dropdown.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Select } from '../../../ui/Form.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { TagList } from '../../../ui/Tags.js';
import { useToast } from '../../../ui/Toast.js';
import { ImportModal } from '../imports/ImportModal.js';
import { useChannelOptions } from '../screens/screenMeta.js';
import { SlideBulkModal, type BulkDialog } from './SlideBulkModals.js';
import { SlideThumb, SlideTypeLabel } from './slideUi.js';
import { SLIDE_TYPE_HINTS, SLIDE_TYPE_ICONS } from './slideMeta.js';
import { TagSidebar } from './TagSidebar.js';
import { formatDuration, t } from '../../../lib/i18n.js';

const DEFAULTS = {
  sort: 'updatedAt',
  order: 'desc',
  filterKeys: ['type', 'tags', 'tagMode', 'untagged', 'importId', 'channelId', 'unused'],
} as const;
const USE_OPTIONS: FilterOption[] = [
  { value: 'true', label: t('slidesPage.inNoChannel') },
  { value: 'false', label: t('slidesPage.inSomeChannel') },
];

const TYPE_OPTIONS: FilterOption[] = SLIDE_TYPES.map((type) => ({
  value: type,
  label: t(`slideTypes.${type}`),
}));
const SORTS = [
  { value: 'updatedAt:desc', label: t('slidesPage.recentlyModified') },
  { value: 'createdAt:desc', label: t('slidesPage.recentlyCreated') },
  { value: 'name:asc', label: t('sort.nameAsc') },
  { value: 'name:desc', label: t('sort.nameDesc') },
  { value: 'defaultDurationMs:desc', label: t('slidesPage.longest') },
];

export function SlidesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const [view, setView] = useLocalState('lam:slidesView', 'grid', ['grid', 'table'] as const);
  const [dialog, setDialog] = useState<BulkDialog>(null);
  const [importOpen, setImportOpen] = useState(false);

  const { list, query, items, total, selection, refreshing } = useDataList<SlideDto>(
    'slides',
    '/api/slides',
    DEFAULTS,
  );

  // Tag names for the filter chips.
  const tagNames = useQuery({
    queryKey: ['tags', 'sidebar'],
    queryFn: () =>
      apiFetch<ListResponse<TagWithCountDto>>('/api/tags?sort=slideCount&order=desc&pageSize=50'),
  });
  const tagOptions: FilterOption[] = (tagNames.data?.items ?? []).map((t) => ({
    value: String(t.id),
    label: t.name,
  }));

  const channels = useChannelOptions();
  const channelOptions: FilterOption[] = (channels.data?.items ?? []).map((c) => ({
    value: String(c.id),
    label: c.name,
  }));

  const bulk = useMutation({
    mutationFn: ({ action, ids }: { action: SlidesBulkAction; ids?: number[] }) =>
      apiFetch<BulkResult>('/api/slides/bulk', {
        method: 'POST',
        body: { selection: ids ? { ids } : selection.toBulk(), action },
      }),
    onSuccess: async (res, { action }) => {
      // Slides not deleted because used in channels: offer to remove and delete them.
      if (action.type === 'delete' && !action.force && res.skipped.length) {
        const ok = await confirm({
          title: t('slidesPage.someInUseTitle'),
          message: t('slidesPage.someInUseMessage', {
            count: res.affected,
            skipped: res.skipped.length,
          }),
          confirmLabel: t('slideEditor.removeAndDelete'),
          cancelLabel: t('slidesPage.leaveThem'),
          variant: 'danger',
        });
        if (ok) {
          bulk.mutate({
            action: { type: 'delete', force: true },
            ids: res.skipped.map((s) => s.id),
          });
          return;
        }
      }
      toast.success(
        <>
          {res.affected} slide aggiornate
          {res.skipped.length > 0 && (
            <>
              , {res.skipped.length} saltate:{' '}
              {res.skipped
                .slice(0, 3)
                .map((s) => s.reason)
                .join('; ')}
              {res.skipped.length > 3 && '…'}
            </>
          )}
        </>,
      );
      setDialog(null);
      selection.clear();
      void qc.invalidateQueries({ queryKey: ['slides'] });
      void qc.invalidateQueries({ queryKey: ['tags'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    type: { name: t('fields.type'), options: TYPE_OPTIONS },
    tags: { name: t('fields.tag'), options: tagOptions },
    tagMode: {
      name: t('slidesPage.tagMode'),
      options: [{ value: 'all', label: t('slidesPage.tagModeAll') }],
    },
    untagged: {
      name: t('slidesPage.untagged'),
      options: [{ value: 'true', label: t('common.yesLower') }],
    },
    importId: { name: t('importsPage.importLabel'), options: [] },
    channelId: { name: t('fields.channel'), options: channelOptions },
    unused: { name: t('tagsPage.usage'), options: USE_OPTIONS },
  });
  const sortValue = `${list.state.sort}:${list.state.order}`;

  const newSlideMenu = (
    <Dropdown
      trigger={(p) => (
        <Button icon={Plus} {...p}>
          {t('slidesPage.newSlide')} <ChevronDown className="size-4" aria-hidden />
        </Button>
      )}
    >
      {(close) =>
        SLIDE_TYPES.map((type) => {
          const Icon = SLIDE_TYPE_ICONS[type];
          return (
            <button
              key={type}
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                void navigate(`/admin/slides/new/${type}`);
              }}
              className="flex w-72 items-start gap-3 px-4 py-2 text-left hover:bg-gray-100"
            >
              <Icon className="mt-0.5 size-5 text-primary" aria-hidden />
              <span>
                <span className="block font-bold text-gray-800">{t(`slideTypes.${type}`)}</span>
                <span className="block text-sm text-gray-500">{SLIDE_TYPE_HINTS[type]}</span>
              </span>
            </button>
          );
        })
      }
    </Dropdown>
  );

  return (
    <>
      <PageHeading
        title={t('nav.slides')}
        actions={
          <Can role="editor">
            <Button variant="light" icon={FileUp} onClick={() => setImportOpen(true)}>
              {t('slidesPage.import')}
            </Button>
            {newSlideMenu}
          </Can>
        }
      />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}

      <div className="grid gap-x-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
        <aside className="hidden lg:block">
          <TagSidebar list={list} />
        </aside>

        <DataList
          loading={refreshing}
          toolbar={
            <>
              <SearchInput
                value={list.state.q}
                onChange={list.setQ}
                placeholder={t('slidePicker.search')}
              />
              <FilterMenu
                label={t('fields.type')}
                options={TYPE_OPTIONS}
                values={list.state.filters.type ?? []}
                onChange={(v) => list.setFilter('type', v)}
              />
              <FilterMenu
                label={t('fields.channel')}
                single
                options={channelOptions}
                values={list.state.filters.channelId ?? []}
                onChange={(v) => list.setFilter('channelId', v)}
              />
              <FilterMenu
                label={t('tagsPage.usage')}
                single
                options={USE_OPTIONS}
                values={list.state.filters.unused ?? []}
                onChange={(v) => list.setFilter('unused', v)}
              />
              <div className="lg:hidden">
                <FilterMenu
                  label={t('fields.tag')}
                  options={tagOptions}
                  values={list.state.filters.tags ?? []}
                  onChange={(v) => list.setFilter('tags', v)}
                />
              </div>
              <div className="ml-auto flex items-center gap-2">
                {view === 'grid' && canEdit && items.length > 0 && (
                  <SelectPageCheckbox selection={selection} />
                )}
                <Select
                  aria-label={t('sort.sortBy')}
                  value={SORTS.some((s) => s.value === sortValue) ? sortValue : ''}
                  onChange={(e) => {
                    const [sort, order] = e.target.value.split(':') as [string, 'asc' | 'desc'];
                    list.setSort(sort, order);
                  }}
                  className="w-auto py-1 text-sm"
                >
                  {!SORTS.some((s) => s.value === sortValue) && (
                    <option value="">{t('slidesPage.customSort')}</option>
                  )}
                  {SORTS.map((s) => (
                    <option key={s.value} value={s.value}>
                      {s.label}
                    </option>
                  ))}
                </Select>
                <div
                  className="flex rounded-default border border-gray-400"
                  role="group"
                  aria-label={t('slidesPage.view')}
                >
                  {(
                    [
                      ['grid', LayoutGrid, t('slidesPage.grid')],
                      ['table', List, t('slidesPage.table')],
                    ] as const
                  ).map(([v, Icon, label]) => (
                    <button
                      key={v}
                      type="button"
                      title={label}
                      aria-label={label}
                      aria-pressed={view === v}
                      onClick={() => setView(v)}
                      className={cn(
                        'px-2 py-1.5',
                        view === v ? 'bg-primary text-white' : 'text-gray-500 hover:bg-gray-100',
                      )}
                    >
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
              </div>
            </>
          }
          chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
          bulkBar={
            canEdit && (
              <BulkActionBar selection={selection} total={total} entity="slides">
                <Dropdown
                  align="left"
                  trigger={(p) => (
                    <Button size="sm" variant="light" icon={TagsIcon} {...p}>
                      {t('fields.tag')} <ChevronDown className="size-3.5" aria-hidden />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <DropdownItem onClick={() => (close(), setDialog('addTags'))}>
                        {t('slidesPage.addTagsMenu')}
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('removeTags'))}>
                        {t('slidesPage.removeTagsMenu')}
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('setTags'))}>
                        {t('slidesPage.setTagsMenu')}
                      </DropdownItem>
                    </>
                  )}
                </Dropdown>
                <Dropdown
                  align="left"
                  trigger={(p) => (
                    <Button size="sm" variant="light" icon={Tv} {...p}>
                      {t('fields.channel')} <ChevronDown className="size-3.5" aria-hidden />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <DropdownItem onClick={() => (close(), setDialog('addToChannel'))}>
                        {t('slidesPage.addToChannelMenu')}
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('removeFromChannel'))}>
                        {t('slidesPage.removeFromChannelMenu')}
                      </DropdownItem>
                      <DropdownItem
                        onClick={async () => {
                          close();
                          if (
                            await confirm({
                              title: t('slidesPage.removeFromAllTitle'),
                              message: t('slidesPage.removeFromAllMessage', {
                                count: selection.count,
                              }),
                              confirmLabel: t('slidesPage.remove'),
                              variant: 'warning',
                            })
                          )
                            bulk.mutate({ action: { type: 'removeFromAllChannels' } });
                        }}
                      >
                        {t('slidesPage.removeFromAll')}
                      </DropdownItem>
                    </>
                  )}
                </Dropdown>
                <Button
                  size="sm"
                  variant="light"
                  icon={Clock}
                  onClick={() => setDialog('duration')}
                >
                  {t('fields.duration')}
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={Paintbrush}
                  onClick={() => setDialog('display')}
                >
                  {t('channelEditor.display')}
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={Copy}
                  loading={bulk.isPending && bulk.variables?.action.type === 'duplicate'}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: t('slidesPage.duplicateTitle'),
                        message: t('slidesPage.duplicateMessage', { count: selection.count }),
                        confirmLabel: t('common.duplicate'),
                      })
                    )
                      bulk.mutate({ action: { type: 'duplicate' } });
                  }}
                >
                  {t('common.duplicate')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  loading={bulk.isPending && bulk.variables?.action.type === 'delete'}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: t('slidesPage.deleteManyTitle'),
                        message: t('slidesPage.deleteManyMessage', { count: selection.count }),
                        confirmLabel: t('common.delete'),
                        variant: 'danger',
                      })
                    )
                      bulk.mutate({ action: { type: 'delete' } });
                  }}
                >
                  {t('common.delete')}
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
              icon={Layers}
              title={list.hasFilters ? t('slidesPage.emptyFiltered') : t('slidesPage.empty')}
              action={
                list.hasFilters ? (
                  <Button variant="link" onClick={list.clearFilters}>
                    {t('list.clearFilters')}
                  </Button>
                ) : (
                  canEdit && (
                    <div className="flex gap-2">
                      <Button variant="light" icon={FileUp} onClick={() => setImportOpen(true)}>
                        {t('slidesPage.importPdfOrImages')}
                      </Button>
                      {newSlideMenu}
                    </div>
                  )
                )
              }
            >
              {!list.hasFilters && t('slidesPage.emptyHint')}
            </EmptyState>
          ) : view === 'grid' ? (
            <ul className="grid grid-cols-1 gap-4 p-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {items.map((s) => {
                const selected = selection.isSelected(s.id);
                return (
                  <li
                    key={s.id}
                    className={cn(
                      'group relative flex flex-col overflow-hidden rounded-default border bg-white transition-shadow hover:shadow-card',
                      selected ? 'border-primary ring-2 ring-primary/40' : 'border-border',
                    )}
                  >
                    <Link to={`/admin/slides/${s.id}`} className="block">
                      <SlideThumb slide={s} />
                    </Link>
                    <div className="flex flex-1 flex-col gap-1 px-3 py-2">
                      <Link
                        to={`/admin/slides/${s.id}`}
                        className="truncate font-bold text-gray-800 hover:text-primary"
                        title={s.name}
                      >
                        {s.name}
                      </Link>
                      <div className="flex items-center justify-between gap-2 text-xs text-gray-500">
                        <SlideTypeLabel type={s.type} />
                        <span>{formatDuration(s.defaultDurationMs)}</span>
                      </div>
                      <TagList tags={s.tags} max={3} />
                    </div>
                    {canEdit && (
                      <div
                        className={cn(
                          'absolute top-2 left-2 rounded bg-white/90 p-1 shadow-sm',
                          !selected &&
                            !selection.count &&
                            'opacity-0 group-hover:opacity-100 focus-within:opacity-100',
                        )}
                      >
                        <SelectRowCheckbox selection={selection} id={s.id} label={s.name} />
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <Table>
              <THead>
                {canEdit && (
                  <TH className="w-10">
                    <SelectPageCheckbox selection={selection} />
                  </TH>
                )}
                <TH className="w-28">
                  <span className="sr-only">{t('common.preview')}</span>
                </TH>
                <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                  {t('fields.name')}
                </SortableTH>
                <SortableTH column="type" {...list.state} onSort={list.toggleSort}>
                  {t('fields.type')}
                </SortableTH>
                <TH>{t('fields.tag')}</TH>
                <SortableTH column="defaultDurationMs" {...list.state} onSort={list.toggleSort}>
                  {t('fields.duration')}
                </SortableTH>
                <SortableTH column="updatedAt" {...list.state} onSort={list.toggleSort}>
                  {t('slidesPage.modified')}
                </SortableTH>
              </THead>
              <tbody>
                {items.map((s) => (
                  <TR key={s.id} selected={selection.isSelected(s.id)}>
                    {canEdit && (
                      <TD>
                        <SelectRowCheckbox selection={selection} id={s.id} label={s.name} />
                      </TD>
                    )}
                    <TD className="py-2">
                      <Link to={`/admin/slides/${s.id}`}>
                        <SlideThumb slide={s} className="w-24 rounded" />
                      </Link>
                    </TD>
                    <TD className="font-bold text-gray-800">
                      <Link
                        to={`/admin/slides/${s.id}`}
                        className="hover:text-primary hover:underline"
                      >
                        {s.name}
                      </Link>
                    </TD>
                    <TD>
                      <SlideTypeLabel type={s.type} />
                    </TD>
                    <TD>
                      <TagList tags={s.tags} />
                    </TD>
                    <TD className="whitespace-nowrap">{formatDuration(s.defaultDurationMs)}</TD>
                    <TD className="whitespace-nowrap">{formatDateTime(s.updatedAt, tz)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </DataList>
      </div>

      <SlideBulkModal
        dialog={dialog}
        count={selection.count}
        pending={bulk.isPending}
        onClose={() => setDialog(null)}
        onSubmit={(action) => bulk.mutate({ action })}
      />
      <ImportModal open={importOpen} onClose={() => setImportOpen(false)} />
    </>
  );
}
