import {
  slugify,
  type BulkResult,
  type ChannelDetailDto,
  type ChannelDto,
  type ChannelsBulkInput,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Copy, Plus, Trash2, Tv } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { Can, useCan, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button } from '../../../ui/Button.js';
import { useConfirm } from '../../../ui/Confirm.js';
import {
  BulkActionBar,
  DataList,
  Pagination,
  SearchInput,
  SelectPageCheckbox,
  SelectRowCheckbox,
} from '../../../ui/DataList.js';
import { Alert, Badge, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Field, Input } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { t } from '../../../lib/i18n.js';

const DEFAULTS = { sort: 'name', order: 'asc', filterKeys: [] } as const;

export function ChannelsPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const [newOpen, setNewOpen] = useState(false);
  const { list, query, items, total, selection, refreshing } = useDataList<ChannelDto>(
    'channels',
    '/api/channels',
    DEFAULTS,
  );

  const bulk = useMutation({
    mutationFn: (action: ChannelsBulkInput['action']) =>
      apiFetch<BulkResult>('/api/channels/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action },
      }),
    onSuccess: (res, action) => {
      toast.success(
        action.type === 'delete'
          ? t('channels.deletedMany', { count: res.affected })
          : t('channels.duplicatedMany', { count: res.affected }),
      );
      selection.clear();
      void qc.invalidateQueries({ queryKey: ['channels'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeading
        title={t('nav.channels')}
        actions={
          <Can role="editor">
            <Button icon={Plus} split onClick={() => setNewOpen(true)}>
              {t('channels.new')}
            </Button>
          </Can>
        }
      />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <SearchInput
            value={list.state.q}
            onChange={list.setQ}
            placeholder={t('channels.search')}
          />
        }
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} entity="channels">
              <Button
                size="sm"
                variant="light"
                icon={Copy}
                loading={bulk.isPending}
                onClick={() => bulk.mutate({ type: 'duplicate' })}
              >
                {t('common.duplicate')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                loading={bulk.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: t('channels.deleteManyTitle'),
                      message: t('channels.deleteManyMessage', { count: selection.count }),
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
            icon={Tv}
            title={list.hasFilters ? t('channels.noneFound') : t('channels.empty')}
            action={
              !list.hasFilters &&
              canEdit && (
                <Button icon={Plus} onClick={() => setNewOpen(true)}>
                  {t('channels.createFirst')}
                </Button>
              )
            }
          >
            {!list.hasFilters && t('channels.emptyHint')}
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
              <SortableTH column="layout" {...list.state} onSort={list.toggleSort}>
                {t('channelEditor.display')}
              </SortableTH>
              <SortableTH
                column="itemCount"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                {t('nav.slides')}
              </SortableTH>
              <TH className="text-right">{t('nav.screens')}</TH>
              <SortableTH column="updatedAt" {...list.state} onSort={list.toggleSort}>
                {t('channels.modified')}
              </SortableTH>
            </THead>
            <tbody>
              {items.map((c) => (
                <TR key={c.id} selected={selection.isSelected(c.id)}>
                  {canEdit && (
                    <TD>
                      <SelectRowCheckbox selection={selection} id={c.id} label={c.name} />
                    </TD>
                  )}
                  <TD>
                    <Link
                      to={`/admin/channels/${c.id}`}
                      className="font-bold text-gray-800 hover:text-primary hover:underline"
                    >
                      {c.name}
                    </Link>
                    {c.description && (
                      <div className="max-w-md truncate text-sm text-gray-500">{c.description}</div>
                    )}
                  </TD>
                  <TD>
                    <Badge tone="info">{t(`layouts.${c.layout}`)}</Badge>
                  </TD>
                  <TD className="text-right">{c.itemCount}</TD>
                  <TD className="text-right">{c.screenCount}</TD>
                  <TD className="whitespace-nowrap">{formatDateTime(c.updatedAt, tz)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>
      <NewChannelModal open={newOpen} onClose={() => setNewOpen(false)} />
    </>
  );
}

function NewChannelModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const create = useMutation({
    mutationFn: () =>
      apiFetch<ChannelDetailDto>('/api/channels', {
        method: 'POST',
        body: { name: name.trim(), slug: slug || slugify(name), layout: 'slideshow' },
      }),
    onSuccess: (c) => {
      onClose();
      void navigate(`/admin/channels/${c.id}`);
    },
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('channels.new')}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button
            type="submit"
            form="new-channel"
            variant="info"
            disabled={!name.trim()}
            loading={create.isPending}
          >
            {t('channels.createAndOpen')}
          </Button>
        </>
      }
    >
      <form
        id="new-channel"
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
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (!slugTouched) setSlug(slugify(e.target.value));
              }}
            />
          )}
        </Field>
        <Field label={t('channels.slugLabel')} hint={t('channels.slugHint')} className="mb-0">
          {(a) => (
            <Input
              {...a}
              value={slug}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value);
              }}
              className="font-mono text-sm"
            />
          )}
        </Field>
      </form>
    </Modal>
  );
}
