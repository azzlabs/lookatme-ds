import {
  ROLES,
  type BulkResult,
  type ListResponse,
  type ResetPasswordResponse,
  type UserDto,
  type UsersBulkInput,
} from '@lookatme/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  EllipsisVertical,
  KeyRound,
  Pencil,
  Trash2,
  UserCheck,
  UserPlus,
  UserX,
  Users,
} from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { useCurrentUser, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useListParams } from '../../../lib/useListParams.js';
import { useSelection } from '../../../lib/useSelection.js';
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
import { Dropdown, DropdownDivider, DropdownItem } from '../../../ui/Dropdown.js';
import { Alert, Badge, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { TemporaryPasswordModal } from './TemporaryPasswordModal.js';
import { UserFormModal } from './UserFormModal.js';
import { t, tNode } from '../../../lib/i18n.js';

const LIST_DEFAULTS = { sort: 'name', order: 'asc', filterKeys: ['role', 'active'] } as const;

const ROLE_OPTIONS: FilterOption[] = [...ROLES]
  .reverse()
  .map((r) => ({ value: r, label: t(`roles.${r}`) }));
const STATUS_OPTIONS: FilterOption[] = [
  { value: 'true', label: t('users.statusActive') },
  { value: 'false', label: t('users.statusInactive') },
];
const ROLE_TONE = { admin: 'danger', editor: 'primary', viewer: 'secondary' } as const;

export function UsersPage() {
  const me = useCurrentUser();
  const tz = useTimezone();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const list = useListParams('users', LIST_DEFAULTS);

  const query = useQuery({
    queryKey: ['users', list.apiQuery],
    queryFn: () => apiFetch<ListResponse<UserDto>>(`/api/users?${list.apiQuery}`),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  const selection = useSelection({
    filterKey: list.filterKey,
    filterParams: list.filterParams,
    pageIds: items.map((u) => u.id),
    total,
  });

  const [editing, setEditing] = useState<UserDto | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [tempPassword, setTempPassword] = useState<{
    name: string;
    email: string;
    password: string;
  } | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ['users'] });

  const bulk = useMutation({
    mutationFn: (action: UsersBulkInput['action']) =>
      apiFetch<BulkResult>('/api/users/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action },
      }),
    onSuccess: (res, action) => {
      const done =
        action.type === 'activate'
          ? t('users.activatedMany', { count: res.affected })
          : t('users.deactivatedMany', { count: res.affected });
      toast.success(
        res.skipped.length > 0
          ? t('users.withSkipped', {
              done,
              count: res.skipped.length,
              reasons: res.skipped.map((s) => s.reason).join('; '),
            })
          : done,
      );
      selection.clear();
      return refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const resetPassword = useMutation({
    mutationFn: (u: UserDto) =>
      apiFetch<ResetPasswordResponse>(`/api/users/${u.id}/reset-password`, { method: 'POST' }),
    onSuccess: (res, u) => {
      setTempPassword({ name: u.name, email: u.email, password: res.temporaryPassword });
      return refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const remove = useMutation({
    mutationFn: (u: UserDto) => apiFetch<void>(`/api/users/${u.id}`, { method: 'DELETE' }),
    onSuccess: (_r, u) => {
      toast.success(t('users.deleted', { name: u.name }));
      return refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const openForm = (u: UserDto | null) => {
    setEditing(u);
    setFormOpen(true);
  };

  const chips = chipsFromParams(list, {
    role: { name: t('fields.role'), options: ROLE_OPTIONS },
    active: { name: t('fields.status'), options: STATUS_OPTIONS },
  });

  return (
    <>
      <PageHeading
        title={t('nav.users')}
        actions={
          <Button icon={UserPlus} split onClick={() => openForm(null)}>
            {t('users.new')}
          </Button>
        }
      />

      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}

      <DataList
        loading={query.isFetching && !query.isPending}
        toolbar={
          <>
            <SearchInput
              value={list.state.q}
              onChange={list.setQ}
              placeholder={t('users.searchPlaceholder')}
            />
            <FilterMenu
              label={t('fields.role')}
              options={ROLE_OPTIONS}
              values={list.state.filters.role ?? []}
              onChange={(v) => list.setFilter('role', v)}
            />
            <FilterMenu
              label={t('fields.status')}
              single
              options={STATUS_OPTIONS}
              values={list.state.filters.active ?? []}
              onChange={(v) => list.setFilter('active', v)}
            />
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        bulkBar={
          <BulkActionBar selection={selection} total={total} entity="users">
            <Button
              size="sm"
              variant="success"
              icon={UserCheck}
              loading={bulk.isPending}
              onClick={() => bulk.mutate({ type: 'activate' })}
            >
              {t('users.activate')}
            </Button>
            <Button
              size="sm"
              variant="warning"
              icon={UserX}
              loading={bulk.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: t('users.deactivateTitle'),
                    message: t('users.deactivateMessage', { count: selection.count }),
                    confirmLabel: t('users.deactivate'),
                    variant: 'warning',
                  })
                )
                  bulk.mutate({ type: 'deactivate' });
              }}
            >
              {t('users.deactivate')}
            </Button>
          </BulkActionBar>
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
          list.hasFilters ? (
            <EmptyState
              icon={Users}
              title={t('users.emptyFiltered')}
              action={
                <Button variant="link" onClick={list.clearFilters}>
                  {t('list.clearFilters')}
                </Button>
              }
            />
          ) : (
            <EmptyState icon={Users} title={t('users.empty')} />
          )
        ) : (
          <Table>
            <THead>
              <TH className="w-10">
                <SelectPageCheckbox selection={selection} />
              </TH>
              <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                {t('fields.name')}
              </SortableTH>
              <SortableTH column="email" {...list.state} onSort={list.toggleSort}>
                {t('fields.email')}
              </SortableTH>
              <SortableTH column="role" {...list.state} onSort={list.toggleSort}>
                {t('fields.role')}
              </SortableTH>
              <TH>{t('fields.status')}</TH>
              <SortableTH column="lastLoginAt" {...list.state} onSort={list.toggleSort}>
                {t('users.lastLogin')}
              </SortableTH>
              <TH className="w-12">
                <span className="sr-only">{t('common.actions')}</span>
              </TH>
            </THead>
            <tbody>
              {items.map((u) => (
                <TR key={u.id} selected={selection.isSelected(u.id)}>
                  <TD>
                    <SelectRowCheckbox selection={selection} id={u.id} label={u.name} />
                  </TD>
                  <TD className="font-bold whitespace-nowrap text-gray-800">
                    <button
                      type="button"
                      className="hover:text-primary hover:underline"
                      onClick={() => openForm(u)}
                    >
                      {u.name}
                    </button>
                    {u.id === me.id && (
                      <span className="ml-2 text-xs font-normal text-gray-500">
                        {t('users.you')}
                      </span>
                    )}
                  </TD>
                  <TD>{u.email}</TD>
                  <TD>
                    <Badge tone={ROLE_TONE[u.role]}>{t(`roles.${u.role}`)}</Badge>
                  </TD>
                  <TD>
                    {u.isActive ? (
                      <Badge tone="success">{t('users.active')}</Badge>
                    ) : (
                      <Badge tone="light">{t('users.inactive')}</Badge>
                    )}
                    {u.mustChangePassword && (
                      <Badge tone="warning" className="ml-1">
                        {t('users.tempPassword')}
                      </Badge>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap">{formatDateTime(u.lastLoginAt, tz)}</TD>
                  <TD>
                    <Dropdown
                      trigger={(p) => (
                        <IconButton
                          icon={EllipsisVertical}
                          label={t('common.actionsFor', { name: u.name })}
                          {...p}
                        />
                      )}
                    >
                      {(close) => (
                        <>
                          <DropdownItem
                            icon={Pencil}
                            onClick={() => {
                              close();
                              openForm(u);
                            }}
                          >
                            {t('common.edit')}
                          </DropdownItem>
                          <DropdownItem
                            icon={KeyRound}
                            onClick={async () => {
                              close();
                              if (
                                await confirm({
                                  title: t('users.resetPasswordTitle'),
                                  message: t('users.resetPasswordMessage', { name: u.name }),
                                  confirmLabel: t('users.reset'),
                                })
                              )
                                resetPassword.mutate(u);
                            }}
                          >
                            {t('users.resetPassword')}
                          </DropdownItem>
                          <DropdownDivider />
                          <DropdownItem
                            icon={Trash2}
                            danger
                            disabled={u.id === me.id}
                            onClick={async () => {
                              close();
                              if (
                                await confirm({
                                  title: t('users.deleteTitle'),
                                  message: tNode('users.deleteMessage', {
                                    name: <strong>{u.name}</strong>,
                                    email: u.email,
                                  }),
                                  confirmLabel: t('common.delete'),
                                  variant: 'danger',
                                })
                              )
                                remove.mutate(u);
                            }}
                          >
                            {t('common.delete')}
                          </DropdownItem>
                        </>
                      )}
                    </Dropdown>
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>

      <UserFormModal
        open={formOpen}
        user={editing}
        onClose={() => setFormOpen(false)}
        onSaved={(res, created) => {
          setFormOpen(false);
          toast.success(
            created ? t('users.created', { name: res.user.name }) : t('common.changesSaved'),
          );
          if (res.temporaryPassword) {
            setTempPassword({
              name: res.user.name,
              email: res.user.email,
              password: res.temporaryPassword,
            });
          }
          void refresh();
        }}
      />
      <TemporaryPasswordModal info={tempPassword} onClose={() => setTempPassword(null)} />
    </>
  );
}
