import {
  AUDIT_ACTIONS,
  isTranslationKey,
  type AuditEntryDto,
  type ListResponse,
  type UserDto,
} from '@lookatme/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { History } from 'lucide-react';
import { apiFetch } from '../../lib/api.js';
import { useTimezone } from '../../lib/auth.js';
import { formatDateTime } from '../../lib/format.js';
import { errorMessage } from '../../lib/forms.js';
import { useListParams } from '../../lib/useListParams.js';
import {
  chipsFromParams,
  DataList,
  FilterChips,
  FilterMenu,
  Pagination,
  SearchInput,
  type FilterOption,
} from '../../ui/DataList.js';
import { Alert, Badge, EmptyState, PageHeading, type Tone } from '../../ui/Feedback.js';
import { Input } from '../../ui/Form.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../ui/Table.js';
import { t } from '../../lib/i18n.js';

const LIST_DEFAULTS = {
  sort: 'createdAt',
  order: 'desc',
  filterKeys: ['action', 'userId', 'from', 'to'],
} as const;

/** Label of an action or entity stored in the log (raw value if there is no translation). */
const label = (group: 'actions' | 'entities', value: string) => {
  const key = `audit.${group}.${value}`;
  return isTranslationKey(key) ? t(key) : value;
};

const ACTION_OPTIONS: FilterOption[] = AUDIT_ACTIONS.map((value) => ({
  value,
  label: label('actions', value),
}));

const ACTION_TONE: Record<string, Tone> = {
  login_failed: 'danger',
  delete: 'danger',
  create: 'success',
  update: 'info',
  bulk: 'warning',
  password_reset: 'warning',
};

/** Details in readable form: `key: value` separated by commas. */
function formatDetails(details: unknown): string {
  if (details == null) return '';
  if (typeof details !== 'object') return String(details);
  return Object.entries(details as Record<string, unknown>)
    .filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && v.length === 0))
    .map(
      ([k, v]) =>
        `${k}: ${Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v)}`,
    )
    .join(' · ');
}

export function AuditLogPage() {
  const tz = useTimezone();
  const list = useListParams('audit', LIST_DEFAULTS);

  const query = useQuery({
    queryKey: ['audit', list.apiQuery],
    queryFn: () => apiFetch<ListResponse<AuditEntryDto>>(`/api/audit-log?${list.apiQuery}`),
    placeholderData: keepPreviousData,
  });
  const users = useQuery({
    queryKey: ['users', 'all-for-filter'],
    queryFn: () => apiFetch<ListResponse<UserDto>>('/api/users?pageSize=100&sort=name'),
    staleTime: 5 * 60_000,
  });
  const userOptions: FilterOption[] = (users.data?.items ?? []).map((u) => ({
    value: String(u.id),
    label: u.name,
  }));

  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const date = (key: 'from' | 'to') => list.state.filters[key]?.[0] ?? '';

  const chips = chipsFromParams(list, {
    action: { name: t('audit.action'), options: ACTION_OPTIONS },
    userId: { name: t('fields.user'), options: userOptions },
    from: { name: t('audit.from') },
    to: { name: t('audit.to') },
  });

  return (
    <>
      <PageHeading title={t('nav.auditLog')} />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={query.isFetching && !query.isPending}
        toolbar={
          <>
            <SearchInput
              value={list.state.q}
              onChange={list.setQ}
              placeholder={t('audit.searchDetails')}
            />
            <FilterMenu
              label={t('audit.action')}
              options={ACTION_OPTIONS}
              values={list.state.filters.action ?? []}
              onChange={(v) => list.setFilter('action', v)}
            />
            <FilterMenu
              label={t('fields.user')}
              single
              options={userOptions}
              values={list.state.filters.userId ?? []}
              onChange={(v) => list.setFilter('userId', v)}
            />
            <label className="flex items-center gap-1 text-sm">
              {t('audit.from')}
              <Input
                type="date"
                value={date('from')}
                onChange={(e) => list.setFilter('from', e.target.value ? [e.target.value] : [])}
                className="w-auto py-1 text-sm"
              />
            </label>
            <label className="flex items-center gap-1 text-sm">
              {t('audit.toInline')}
              <Input
                type="date"
                value={date('to')}
                onChange={(e) => list.setFilter('to', e.target.value ? [e.target.value] : [])}
                className="w-auto py-1 text-sm"
              />
            </label>
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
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
            icon={History}
            title={list.hasFilters ? t('audit.emptyFiltered') : t('audit.empty')}
          />
        ) : (
          <Table>
            <THead>
              <SortableTH column="createdAt" {...list.state} onSort={list.toggleSort}>
                {t('audit.date')}
              </SortableTH>
              <TH>{t('fields.user')}</TH>
              <TH>{t('audit.action')}</TH>
              <TH>{t('audit.object')}</TH>
              <TH>{t('audit.details')}</TH>
            </THead>
            <tbody>
              {items.map((e) => (
                <TR key={e.id}>
                  <TD className="whitespace-nowrap">{formatDateTime(e.createdAt, tz)}</TD>
                  <TD className="whitespace-nowrap">
                    {e.userName ?? <span className="text-gray-400">—</span>}
                  </TD>
                  <TD>
                    <Badge tone={ACTION_TONE[e.action] ?? 'light'}>
                      {label('actions', e.action)}
                    </Badge>
                  </TD>
                  <TD className="whitespace-nowrap">
                    {e.entity
                      ? `${label('entities', e.entity)}${e.entityId ? ` #${e.entityId}` : ''}`
                      : '—'}
                  </TD>
                  <TD className="max-w-md truncate text-sm" title={formatDetails(e.details)}>
                    {formatDetails(e.details)}
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>
    </>
  );
}
