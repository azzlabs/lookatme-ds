import {
  tagColor,
  type BulkResult,
  type TagDto,
  type TagsBulkInput,
  type TagWithCountDto,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  Check,
  EllipsisVertical,
  GitMerge,
  Pencil,
  Plus,
  Tags as TagsIcon,
  Trash2,
  X,
} from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { formatDate } from '../../../lib/format.js';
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
} from '../../../ui/DataList.js';
import { Dropdown, DropdownDivider, DropdownItem } from '../../../ui/Dropdown.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Field, Input } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { TagBadge, TagInput, type TagChoice } from '../../../ui/Tags.js';
import { useToast } from '../../../ui/Toast.js';
import { t, tNode } from '../../../lib/i18n.js';

const DEFAULTS = { sort: 'name', order: 'asc', filterKeys: ['unused'] } as const;
const UNUSED_OPTIONS = [{ value: 'true', label: t('tagsPage.onlyUnused') }];

export function TagsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const { list, query, items, total, selection, refreshing } = useDataList<TagWithCountDto>(
    'tags',
    '/api/tags',
    DEFAULTS,
  );
  const [editingId, setEditingId] = useState<number | null>(null);
  const [newOpen, setNewOpen] = useState(false);
  // Merge: a single tag (id) or the selection ('bulk').
  const [mergeSource, setMergeSource] = useState<TagWithCountDto | 'bulk' | null>(null);

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['tags'] });
    void qc.invalidateQueries({ queryKey: ['slides'] });
  };

  const update = useMutation({
    mutationFn: ({ id, ...body }: { id: number; name?: string; color?: string | null }) =>
      apiFetch<TagDto>(`/api/tags/${id}`, { method: 'PATCH', body }),
    onSuccess: () => {
      setEditingId(null);
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: (tag: TagWithCountDto) =>
      apiFetch<void>(`/api/tags/${tag.id}`, { method: 'DELETE' }),
    onSuccess: (_r, tag) => {
      toast.success(t('tagsPage.deleted', { name: tag.name }));
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const merge = useMutation({
    mutationFn: async (intoTagId: number) => {
      if (mergeSource === 'bulk') {
        const body: TagsBulkInput = {
          selection: selection.toBulk(),
          action: { type: 'merge', intoTagId },
        };
        return apiFetch<BulkResult>('/api/tags/bulk', { method: 'POST', body });
      }
      await apiFetch(`/api/tags/${(mergeSource as TagWithCountDto).id}/merge`, {
        method: 'POST',
        body: { intoTagId },
      });
      return { affected: 1, skipped: [] } satisfies BulkResult;
    },
    onSuccess: (res) => {
      toast.success(t('tagsPage.merged', { count: res.affected }));
      setMergeSource(null);
      selection.clear();
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const bulkDelete = useMutation({
    mutationFn: () =>
      apiFetch<BulkResult>('/api/tags/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action: { type: 'delete' } },
      }),
    onSuccess: (res) => {
      toast.success(t('tagsPage.deletedMany', { count: res.affected }));
      selection.clear();
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    unused: { name: t('tagsPage.usage'), options: UNUSED_OPTIONS },
  });

  return (
    <>
      <PageHeading
        title={t('nav.tags')}
        actions={
          canEdit && (
            <Button icon={Plus} split onClick={() => setNewOpen(true)}>
              {t('tagsPage.new')}
            </Button>
          )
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
              placeholder={t('tagsPage.search')}
            />
            <FilterMenu
              label={t('tagsPage.usage')}
              single
              options={UNUSED_OPTIONS}
              values={list.state.filters.unused ?? []}
              onChange={(v) => list.setFilter('unused', v)}
            />
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} entity="tags">
              <Button
                size="sm"
                variant="light"
                icon={GitMerge}
                onClick={() => setMergeSource('bulk')}
              >
                {t('tagsPage.mergeInto')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                loading={bulkDelete.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: t('tagsPage.deleteManyTitle'),
                      message: t('tagsPage.deleteManyMessage', { count: selection.count }),
                      confirmLabel: t('common.delete'),
                      variant: 'danger',
                    })
                  )
                    bulkDelete.mutate();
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
            icon={TagsIcon}
            title={list.hasFilters ? t('tagsPage.emptyFiltered') : t('tagsPage.empty')}
          >
            {!list.hasFilters && t('tagsPage.emptyHint')}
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
              <TH>{t('fields.color')}</TH>
              <SortableTH
                column="slideCount"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                {t('nav.slides')}
              </SortableTH>
              <SortableTH column="createdAt" {...list.state} onSort={list.toggleSort}>
                {t('tagsPage.createdAt')}
              </SortableTH>
              <TH className="w-12">
                <span className="sr-only">{t('common.actions')}</span>
              </TH>
            </THead>
            <tbody>
              {items.map((tag) => (
                <TR key={tag.id} selected={selection.isSelected(tag.id)}>
                  {canEdit && (
                    <TD>
                      <SelectRowCheckbox selection={selection} id={tag.id} label={tag.name} />
                    </TD>
                  )}
                  <TD>
                    {editingId === tag.id ? (
                      <RenameForm
                        tag={tag}
                        pending={update.isPending}
                        onCancel={() => setEditingId(null)}
                        onSave={(name) => update.mutate({ id: tag.id, name })}
                      />
                    ) : (
                      <TagBadge tag={tag} />
                    )}
                  </TD>
                  <TD>
                    <input
                      type="color"
                      aria-label={t('tagsPage.colorOf', { name: tag.name })}
                      disabled={!canEdit}
                      defaultValue={tag.color}
                      onBlur={(e) => {
                        if (e.target.value !== tag.color)
                          update.mutate({ id: tag.id, color: e.target.value });
                      }}
                      className="h-7 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5 disabled:cursor-default"
                    />
                  </TD>
                  <TD className="text-right">
                    {tag.slideCount > 0 ? (
                      <Link
                        to={`/admin/slides?tags=${tag.id}`}
                        className="text-primary hover:underline"
                      >
                        {tag.slideCount}
                      </Link>
                    ) : (
                      <span className="text-gray-400">0</span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap">{formatDate(tag.createdAt, tz)}</TD>
                  <TD>
                    {canEdit && (
                      <Dropdown
                        trigger={(p) => (
                          <IconButton
                            icon={EllipsisVertical}
                            label={t('common.actionsFor', { name: tag.name })}
                            {...p}
                          />
                        )}
                      >
                        {(close) => (
                          <>
                            <DropdownItem
                              icon={Pencil}
                              onClick={() => (close(), setEditingId(tag.id))}
                            >
                              {t('tagsPage.rename')}
                            </DropdownItem>
                            <DropdownItem
                              icon={GitMerge}
                              onClick={() => (close(), setMergeSource(tag))}
                            >
                              {t('tagsPage.mergeInto')}
                            </DropdownItem>
                            <DropdownItem
                              icon={X}
                              onClick={() => {
                                close();
                                update.mutate({ id: tag.id, color: null });
                              }}
                            >
                              {t('tagsPage.autoColor')}
                            </DropdownItem>
                            <DropdownDivider />
                            <DropdownItem
                              icon={Trash2}
                              danger
                              onClick={async () => {
                                close();
                                if (
                                  await confirm({
                                    title: t('tagsPage.deleteTitle'),
                                    message: t('tagsPage.deleteMessage', {
                                      name: tag.name,
                                      count: tag.slideCount,
                                    }),
                                    confirmLabel: t('common.delete'),
                                    variant: 'danger',
                                  })
                                )
                                  remove.mutate(tag);
                              }}
                            >
                              {t('common.delete')}
                            </DropdownItem>
                          </>
                        )}
                      </Dropdown>
                    )}
                  </TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>

      <NewTagModal open={newOpen} onClose={() => setNewOpen(false)} onCreated={refresh} />
      <MergeModal
        source={mergeSource}
        count={selection.count}
        pending={merge.isPending}
        onClose={() => setMergeSource(null)}
        onMerge={(id) => merge.mutate(id)}
      />
    </>
  );
}

function RenameForm({
  tag,
  pending,
  onSave,
  onCancel,
}: {
  tag: TagDto;
  pending: boolean;
  onSave: (name: string) => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(tag.name);
  return (
    <form
      className="flex items-center gap-1"
      onSubmit={(e) => {
        e.preventDefault();
        if (name.trim() && name.trim() !== tag.name) onSave(name.trim());
        else onCancel();
      }}
    >
      <Input
        autoFocus
        aria-label={t('tagsPage.newName')}
        value={name}
        maxLength={50}
        onChange={(e) => setName(e.target.value)}
        onKeyDown={(e) => e.key === 'Escape' && onCancel()}
        className="max-w-56 py-1 text-sm"
      />
      <IconButton icon={Check} label={t('common.save')} type="submit" disabled={pending} />
      <IconButton icon={X} label={t('common.cancel')} onClick={onCancel} />
    </form>
  );
}

function NewTagModal({
  open,
  onClose,
  onCreated,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: () => void;
}) {
  const toast = useToast();
  const [name, setName] = useState('');
  const [color, setColor] = useState<string | null>(null);
  const create = useMutation({
    mutationFn: () =>
      apiFetch<TagDto>('/api/tags', { method: 'POST', body: { name: name.trim(), color } }),
    onSuccess: (tag) => {
      toast.success(t('tagsPage.created', { name: tag.name }));
      setName('');
      setColor(null);
      onCreated();
      onClose();
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('tagsPage.new')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="new-tag"
            variant="info"
            disabled={!name.trim()}
            loading={create.isPending}
          >
            {t('common.create')}
          </Button>
        </>
      }
    >
      <form
        id="new-tag"
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate();
        }}
      >
        {create.error && <Alert tone="danger">{errorMessage(create.error)}</Alert>}
        <Field label={t('fields.name')} required>
          {(a) => (
            <Input
              {...a}
              autoFocus
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          )}
        </Field>
        <Field label={t('fields.color')} hint={t('tagsPage.colorHint')} className="mb-0">
          {(a) => (
            <div className="flex items-center gap-3">
              <input
                {...a}
                type="color"
                value={color ?? tagColor(name || 'x')}
                onChange={(e) => setColor(e.target.value)}
                className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
              />
              {name.trim() && (
                <TagBadge tag={{ name: name.trim(), color: color ?? tagColor(name) }} />
              )}
            </div>
          )}
        </Field>
      </form>
    </Modal>
  );
}

function MergeModal({
  source,
  count,
  pending,
  onClose,
  onMerge,
}: {
  source: TagWithCountDto | 'bulk' | null;
  count: number;
  pending: boolean;
  onClose: () => void;
  onMerge: (intoTagId: number) => void;
}) {
  const [target, setTarget] = useState<TagChoice[]>([]);
  const into = target[0];
  const close = () => {
    setTarget([]);
    onClose();
  };
  return (
    <Modal
      open={source !== null}
      onClose={close}
      title={t('tagsPage.mergeTitle')}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            {t('common.cancel')}
          </Button>
          <Button
            variant="info"
            disabled={!into?.id}
            loading={pending}
            onClick={() => into?.id && onMerge(into.id)}
          >
            {t('tagsPage.merge')}
          </Button>
        </>
      }
    >
      <p className="mb-4">
        {source === 'bulk'
          ? t('tagsPage.mergeManyMessage', { count })
          : source &&
            tNode('tagsPage.mergeMessage', {
              count: source.slideCount,
              tag: <strong>{source.name}</strong>,
              name: source.name,
            })}
      </p>
      <Field label={t('tagsPage.target')} className="mb-0">
        {(a) => (
          <TagInput
            id={a.id}
            value={target}
            onChange={(v) => setTarget(v.slice(-1))}
            allowCreate={false}
            placeholder={t('tagsPage.searchOne')}
          />
        )}
      </Field>
    </Modal>
  );
}
