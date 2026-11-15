import {
  formatDuration,
  SLIDE_TYPE_LABELS,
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

const DEFAULTS = {
  sort: 'updatedAt',
  order: 'desc',
  filterKeys: ['type', 'tags', 'tagMode', 'untagged', 'importId', 'channelId', 'unused'],
} as const;
const USE_OPTIONS: FilterOption[] = [
  { value: 'true', label: 'In nessun canale' },
  { value: 'false', label: 'In almeno un canale' },
];

const TYPE_OPTIONS: FilterOption[] = SLIDE_TYPES.map((t) => ({
  value: t,
  label: SLIDE_TYPE_LABELS[t],
}));
const SORTS = [
  { value: 'updatedAt:desc', label: 'Modificate di recente' },
  { value: 'createdAt:desc', label: 'Create di recente' },
  { value: 'name:asc', label: 'Nome (A-Z)' },
  { value: 'name:desc', label: 'Nome (Z-A)' },
  { value: 'defaultDurationMs:desc', label: 'Durata maggiore' },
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

  // Nomi dei tag per i chip dei filtri.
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
      // Slide non eliminate perché usate nei canali: si propone di toglierle ed eliminarle.
      if (action.type === 'delete' && !action.force && res.skipped.length) {
        const ok = await confirm({
          title: 'Alcune slide sono usate nei canali',
          message: `${res.affected} slide eliminate. ${res.skipped.length} sono usate in almeno un canale: vuoi toglierle dai canali ed eliminarle?`,
          confirmLabel: 'Togli ed elimina',
          cancelLabel: 'Lasciale',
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
    type: { name: 'Tipo', options: TYPE_OPTIONS },
    tags: { name: 'Tag', options: tagOptions },
    tagMode: { name: 'Modalità tag', options: [{ value: 'all', label: 'tutti' }] },
    untagged: { name: 'Senza tag', options: [{ value: 'true', label: 'sì' }] },
    importId: { name: 'Importazione', options: [] },
    channelId: { name: 'Canale', options: channelOptions },
    unused: { name: 'Utilizzo', options: USE_OPTIONS },
  });
  const sortValue = `${list.state.sort}:${list.state.order}`;

  const newSlideMenu = (
    <Dropdown
      trigger={(p) => (
        <Button icon={Plus} {...p}>
          Nuova slide <ChevronDown className="size-4" aria-hidden />
        </Button>
      )}
    >
      {(close) =>
        SLIDE_TYPES.map((t) => {
          const Icon = SLIDE_TYPE_ICONS[t];
          return (
            <button
              key={t}
              type="button"
              role="menuitem"
              onClick={() => {
                close();
                void navigate(`/admin/slides/new/${t}`);
              }}
              className="flex w-72 items-start gap-3 px-4 py-2 text-left hover:bg-gray-100"
            >
              <Icon className="mt-0.5 size-5 text-primary" aria-hidden />
              <span>
                <span className="block font-bold text-gray-800">{SLIDE_TYPE_LABELS[t]}</span>
                <span className="block text-sm text-gray-500">{SLIDE_TYPE_HINTS[t]}</span>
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
        title="Slide"
        actions={
          <Can role="editor">
            <Button variant="light" icon={FileUp} onClick={() => setImportOpen(true)}>
              Importa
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
                placeholder="Cerca per nome o tag"
              />
              <FilterMenu
                label="Tipo"
                options={TYPE_OPTIONS}
                values={list.state.filters.type ?? []}
                onChange={(v) => list.setFilter('type', v)}
              />
              <FilterMenu
                label="Canale"
                single
                options={channelOptions}
                values={list.state.filters.channelId ?? []}
                onChange={(v) => list.setFilter('channelId', v)}
              />
              <FilterMenu
                label="Utilizzo"
                single
                options={USE_OPTIONS}
                values={list.state.filters.unused ?? []}
                onChange={(v) => list.setFilter('unused', v)}
              />
              <div className="lg:hidden">
                <FilterMenu
                  label="Tag"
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
                  aria-label="Ordina per"
                  value={SORTS.some((s) => s.value === sortValue) ? sortValue : ''}
                  onChange={(e) => {
                    const [sort, order] = e.target.value.split(':') as [string, 'asc' | 'desc'];
                    list.setSort(sort, order);
                  }}
                  className="w-auto py-1 text-sm"
                >
                  {!SORTS.some((s) => s.value === sortValue) && (
                    <option value="">Ordinamento personalizzato</option>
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
                  aria-label="Vista"
                >
                  {(
                    [
                      ['grid', LayoutGrid, 'Griglia'],
                      ['table', List, 'Tabella'],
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
              <BulkActionBar selection={selection} total={total} noun={['slide', 'slide']} feminine>
                <Dropdown
                  align="left"
                  trigger={(p) => (
                    <Button size="sm" variant="light" icon={TagsIcon} {...p}>
                      Tag <ChevronDown className="size-3.5" aria-hidden />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <DropdownItem onClick={() => (close(), setDialog('addTags'))}>
                        Aggiungi tag…
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('removeTags'))}>
                        Rimuovi tag…
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('setTags'))}>
                        Sostituisci tag…
                      </DropdownItem>
                    </>
                  )}
                </Dropdown>
                <Dropdown
                  align="left"
                  trigger={(p) => (
                    <Button size="sm" variant="light" icon={Tv} {...p}>
                      Canale <ChevronDown className="size-3.5" aria-hidden />
                    </Button>
                  )}
                >
                  {(close) => (
                    <>
                      <DropdownItem onClick={() => (close(), setDialog('addToChannel'))}>
                        Aggiungi a un canale…
                      </DropdownItem>
                      <DropdownItem onClick={() => (close(), setDialog('removeFromChannel'))}>
                        Togli da un canale…
                      </DropdownItem>
                      <DropdownItem
                        onClick={async () => {
                          close();
                          if (
                            await confirm({
                              title: 'Togliere le slide da tutti i canali?',
                              message: `${selection.count} slide verranno tolte da tutti i canali in cui compaiono. Le slide restano nella libreria.`,
                              confirmLabel: 'Togli',
                              variant: 'warning',
                            })
                          )
                            bulk.mutate({ action: { type: 'removeFromAllChannels' } });
                        }}
                      >
                        Togli da tutti i canali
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
                  Durata
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={Paintbrush}
                  onClick={() => setDialog('display')}
                >
                  Visualizzazione
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={Copy}
                  loading={bulk.isPending && bulk.variables?.action.type === 'duplicate'}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Duplicare le slide?',
                        message: `Verranno create ${selection.count} copie, con gli stessi tag.`,
                        confirmLabel: 'Duplica',
                      })
                    )
                      bulk.mutate({ action: { type: 'duplicate' } });
                  }}
                >
                  Duplica
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  loading={bulk.isPending && bulk.variables?.action.type === 'delete'}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Eliminare le slide selezionate?',
                        message: `${selection.count} slide verranno eliminate definitivamente. Quelle usate nei canali verranno saltate (potrai decidere dopo). I media restano nella libreria.`,
                        confirmLabel: 'Elimina',
                        variant: 'danger',
                      })
                    )
                      bulk.mutate({ action: { type: 'delete' } });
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
              icon={Layers}
              title={list.hasFilters ? 'Nessuna slide per questi filtri' : 'Nessuna slide'}
              action={
                list.hasFilters ? (
                  <Button variant="link" onClick={list.clearFilters}>
                    Azzera filtri
                  </Button>
                ) : (
                  canEdit && (
                    <div className="flex gap-2">
                      <Button variant="light" icon={FileUp} onClick={() => setImportOpen(true)}>
                        Importa PDF o immagini
                      </Button>
                      {newSlideMenu}
                    </div>
                  )
                )
              }
            >
              {!list.hasFilters &&
                'Crea una slide da un file o importa un PDF: ogni pagina diventa una slide.'}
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
                  <span className="sr-only">Anteprima</span>
                </TH>
                <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                  Nome
                </SortableTH>
                <SortableTH column="type" {...list.state} onSort={list.toggleSort}>
                  Tipo
                </SortableTH>
                <TH>Tag</TH>
                <SortableTH column="defaultDurationMs" {...list.state} onSort={list.toggleSort}>
                  Durata
                </SortableTH>
                <SortableTH column="updatedAt" {...list.state} onSort={list.toggleSort}>
                  Modificata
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
