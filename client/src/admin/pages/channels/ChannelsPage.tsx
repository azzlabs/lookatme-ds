import {
  CHANNEL_LAYOUT_LABELS,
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
        `${res.affected} canali ${action.type === 'delete' ? 'eliminati' : 'duplicati'}`,
      );
      selection.clear();
      void qc.invalidateQueries({ queryKey: ['channels'] });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  return (
    <>
      <PageHeading
        title="Canali"
        actions={
          <Can role="editor">
            <Button icon={Plus} split onClick={() => setNewOpen(true)}>
              Nuovo canale
            </Button>
          </Can>
        }
      />
      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <SearchInput value={list.state.q} onChange={list.setQ} placeholder="Cerca canali" />
        }
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} noun={['canale', 'canali']}>
              <Button
                size="sm"
                variant="light"
                icon={Copy}
                loading={bulk.isPending}
                onClick={() => bulk.mutate({ type: 'duplicate' })}
              >
                Duplica
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                loading={bulk.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: 'Eliminare i canali selezionati?',
                      message: `${selection.count} canali verranno eliminati. Gli schermi che li usavano resteranno senza canale; le slide restano nella libreria.`,
                      confirmLabel: 'Elimina',
                      variant: 'danger',
                    })
                  )
                    bulk.mutate({ type: 'delete' });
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
            icon={Tv}
            title={list.hasFilters ? 'Nessun canale trovato' : 'Nessun canale'}
            action={
              !list.hasFilters &&
              canEdit && (
                <Button icon={Plus} onClick={() => setNewOpen(true)}>
                  Crea il primo canale
                </Button>
              )
            }
          >
            {!list.hasFilters &&
              'Un canale è una sequenza di slide da mostrare su uno o più schermi.'}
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
                Nome
              </SortableTH>
              <SortableTH column="layout" {...list.state} onSort={list.toggleSort}>
                Visualizzazione
              </SortableTH>
              <SortableTH
                column="itemCount"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                Slide
              </SortableTH>
              <TH className="text-right">Schermi</TH>
              <SortableTH column="updatedAt" {...list.state} onSort={list.toggleSort}>
                Modificato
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
                    <Badge tone="info">{CHANNEL_LAYOUT_LABELS[c.layout]}</Badge>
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
      title="Nuovo canale"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          <Button
            type="submit"
            form="new-channel"
            variant="info"
            disabled={!name.trim()}
            loading={create.isPending}
          >
            Crea e apri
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
        <Field label="Nome" required>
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
        <Field
          label="Identificativo (slug)"
          hint="Lettere minuscole, numeri e trattini."
          className="mb-0"
        >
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
