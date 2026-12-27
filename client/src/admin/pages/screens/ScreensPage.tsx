import {
  slugify,
  type BulkResult,
  type ScreenDetailDto,
  type ScreenDto,
  type ScreensBulkInput,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ExternalLink, Eye, Monitor, Plus, RefreshCw, Trash2, Tv } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { Can, useCan } from '../../../lib/auth.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button, IconButton } from '../../../ui/Button.js';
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
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Select } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { ScreenFields, StatusDot } from './screenUi.js';
import {
  lastSeenLabel,
  playerUrl,
  useChannelOptions,
  type ScreenFormValues,
} from './screenMeta.js';
import { t } from '../../../lib/i18n.js';

const DEFAULTS = { sort: 'name', order: 'asc', filterKeys: ['status', 'channelId'] } as const;
const STATUS_OPTIONS: FilterOption[] = [
  { value: 'online', label: 'Online' },
  { value: 'offline', label: 'Offline' },
];

export function ScreensPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = useCan('editor');
  const channels = useChannelOptions();
  const [newOpen, setNewOpen] = useState(false);
  const [channelDialog, setChannelDialog] = useState(false);
  const { list, query, items, total, selection, refreshing } = useDataList<ScreenDto>(
    'screens',
    '/api/screens',
    DEFAULTS,
  );

  const channelOptions: FilterOption[] = (channels.data?.items ?? []).map((c) => ({
    value: String(c.id),
    label: c.name,
  }));
  const channelName = (id: number | null) => channels.data?.items.find((c) => c.id === id)?.name;

  const command = useMutation({
    mutationFn: ({ id, command }: { id: number; command: 'reload' | 'identify' }) =>
      apiFetch<{ delivered: number }>(`/api/screens/${id}/commands`, {
        method: 'POST',
        body: { command },
      }),
    onSuccess: (res) =>
      res.delivered ? toast.success(t('screens.commandSent')) : toast.info(t('screens.isOffline')),
    onError: (err) => toast.error(errorMessage(err)),
  });
  const bulk = useMutation({
    mutationFn: (action: ScreensBulkInput['action']) =>
      apiFetch<BulkResult>('/api/screens/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action },
      }),
    onSuccess: (res) => {
      toast.success(
        res.skipped.length
          ? t('screens.updatedSkipped', { count: res.affected, skipped: res.skipped.length })
          : t('screens.updatedMany', { count: res.affected }),
      );
      setChannelDialog(false);
      selection.clear();
      void qc.invalidateQueries({ queryKey: ['screens'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    status: { name: t('fields.status'), options: STATUS_OPTIONS },
    channelId: { name: t('fields.channel'), options: channelOptions },
  });

  return (
    <>
      <PageHeading
        title={t('nav.screens')}
        actions={
          <Can role="editor">
            <Button icon={Plus} split onClick={() => setNewOpen(true)}>
              {t('screens.new')}
            </Button>
          </Can>
        }
      />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <>
            <SearchInput
              value={list.state.q}
              onChange={list.setQ}
              placeholder={t('screens.search')}
            />
            <FilterMenu
              label={t('fields.status')}
              single
              options={STATUS_OPTIONS}
              values={list.state.filters.status ?? []}
              onChange={(v) => list.setFilter('status', v)}
            />
            <FilterMenu
              label={t('fields.channel')}
              single
              options={channelOptions}
              values={list.state.filters.channelId ?? []}
              onChange={(v) => list.setFilter('channelId', v)}
            />
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} entity="screens">
              <Button size="sm" variant="light" icon={Tv} onClick={() => setChannelDialog(true)}>
                {t('screens.defaultChannel')}
              </Button>
              <Button
                size="sm"
                variant="light"
                icon={Eye}
                onClick={() => bulk.mutate({ type: 'command', command: 'identify' })}
              >
                {t('screens.identify')}
              </Button>
              <Button
                size="sm"
                variant="light"
                icon={RefreshCw}
                onClick={() => bulk.mutate({ type: 'command', command: 'reload' })}
              >
                {t('screens.reload')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                onClick={async () => {
                  if (
                    await confirm({
                      title: t('screens.deleteManyTitle'),
                      message: t('screens.deleteManyMessage', { count: selection.count }),
                      confirmLabel: t('common.delete'),
                      variant: 'danger',
                    })
                  )
                    bulk.mutate({ type: 'delete' });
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
            icon={Monitor}
            title={list.hasFilters ? t('screens.emptyFiltered') : t('dashboard.noScreens')}
            action={
              !list.hasFilters &&
              canEdit && (
                <Button icon={Plus} onClick={() => setNewOpen(true)}>
                  {t('screens.addOne')}
                </Button>
              )
            }
          >
            {!list.hasFilters && t('screens.emptyHint')}
          </EmptyState>
        ) : (
          <Table>
            <THead>
              {canEdit && (
                <TH className="w-10">
                  <SelectPageCheckbox selection={selection} />
                </TH>
              )}
              <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                {t('fields.name')}
              </SortableTH>
              <SortableTH column="status" {...list.state} onSort={list.toggleSort}>
                {t('fields.status')}
              </SortableTH>
              <TH>{t('screens.onAir')}</TH>
              <TH>{t('importsPage.resolution')}</TH>
              <SortableTH column="lastSeenAt" {...list.state} onSort={list.toggleSort}>
                {t('dashboard.lastContact')}
              </SortableTH>
              <TH className="w-32">
                <span className="sr-only">{t('common.actions')}</span>
              </TH>
            </THead>
            <tbody>
              {items.map((s) => (
                <TR key={s.id} selected={selection.isSelected(s.id)}>
                  {canEdit && (
                    <TD>
                      <SelectRowCheckbox selection={selection} id={s.id} label={s.name} />
                    </TD>
                  )}
                  <TD>
                    <Link
                      to={`/admin/screens/${s.id}`}
                      className="font-bold text-gray-800 hover:text-primary hover:underline"
                    >
                      {s.name}
                    </Link>
                    {s.location && <div className="text-sm text-gray-500">{s.location}</div>}
                  </TD>
                  <TD>
                    <StatusDot online={s.online} />
                  </TD>
                  <TD>
                    {s.online && s.currentChannelId ? (
                      (channelName(s.currentChannelId) ?? '—')
                    ) : s.defaultChannel ? (
                      <span className="text-gray-500">{s.defaultChannel.name}</span>
                    ) : (
                      <span className="text-gray-400">{t('common.noChannel')}</span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap text-sm">
                    {s.width} × {s.height}
                  </TD>
                  <TD className="whitespace-nowrap text-sm">{lastSeenLabel(s)}</TD>
                  <TD className="whitespace-nowrap">
                    <a
                      href={playerUrl(s.publicKey)}
                      target="_blank"
                      rel="noreferrer"
                      title={t('screens.openPlayer')}
                      aria-label={t('screens.openPlayerOf', { name: s.name })}
                      className="inline-flex size-8 items-center justify-center rounded-full text-gray-500 hover:bg-gray-200 hover:text-gray-800"
                    >
                      <ExternalLink className="size-4" />
                    </a>
                    {canEdit && (
                      <>
                        <IconButton
                          icon={Eye}
                          label={t('screens.identify')}
                          disabled={!s.online}
                          onClick={() => command.mutate({ id: s.id, command: 'identify' })}
                        />
                        <IconButton
                          icon={RefreshCw}
                          label={t('screens.reload')}
                          disabled={!s.online}
                          onClick={() => command.mutate({ id: s.id, command: 'reload' })}
                        />
                      </>
                    )}
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>

      <NewScreenModal open={newOpen} onClose={() => setNewOpen(false)} />
      <ChannelDialog
        open={channelDialog}
        count={selection.count}
        pending={bulk.isPending}
        onClose={() => setChannelDialog(false)}
        onApply={(channelId) => bulk.mutate({ type: 'setDefaultChannel', channelId })}
      />
    </>
  );
}

function ChannelDialog({
  open,
  count,
  pending,
  onClose,
  onApply,
}: {
  open: boolean;
  count: number;
  pending: boolean;
  onClose: () => void;
  onApply: (channelId: number | null) => void;
}) {
  const channels = useChannelOptions();
  const [value, setValue] = useState('');
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('screens.defaultChannel')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="info"
            loading={pending}
            onClick={() => onApply(value ? Number(value) : null)}
          >
            Applica a {count} schermi
          </Button>
        </>
      }
    >
      <Select
        aria-label={t('fields.channel')}
        value={value}
        onChange={(e) => setValue(e.target.value)}
      >
        <option value="">{t('common.none')}</option>
        {(channels.data?.items ?? []).map((c) => (
          <option key={c.id} value={c.id}>
            {c.name}
          </option>
        ))}
      </Select>
    </Modal>
  );
}

const EMPTY: ScreenFormValues = {
  name: '',
  slug: '',
  location: '',
  width: 1920,
  height: 1080,
  orientation: 'landscape',
  defaultChannelId: null,
};

function NewScreenModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [values, setValues] = useState(EMPTY);
  const [slugTouched, setSlugTouched] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useMutation({
    mutationFn: () => apiFetch<ScreenDetailDto>('/api/screens', { method: 'POST', body: values }),
    onSuccess: (s) => {
      setValues(EMPTY);
      setSlugTouched(false);
      onClose();
      void navigate(`/admin/screens/${s.id}`);
    },
    onError: (err) => {
      const details = (err as { details?: Record<string, string[]> }).details;
      if (details)
        setErrors(Object.fromEntries(Object.entries(details).map(([k, v]) => [k, String(v[0])])));
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="lg"
      title={t('screens.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="info"
            disabled={!values.name.trim() || !values.slug}
            loading={create.isPending}
            onClick={() => create.mutate()}
          >
            {t('screens.createScreen')}
          </Button>
        </>
      }
    >
      {create.error && !Object.keys(errors).length && (
        <Alert tone="danger">{errorMessage(create.error)}</Alert>
      )}
      <ScreenFields
        values={values}
        errors={errors}
        onChange={(p) => {
          if (p.slug !== undefined) setSlugTouched(true);
          setValues((v) => ({ ...v, ...p }));
        }}
        onNameChange={(name) =>
          setValues((v) => ({ ...v, name, slug: slugTouched ? v.slug : slugify(name) }))
        }
      />
    </Modal>
  );
}
