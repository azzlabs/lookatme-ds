import { counterInputSchema, type CounterDto, type CounterInput } from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Plus, Ticket } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button } from '../../../ui/Button.js';
import { DataList, Pagination, SearchInput } from '../../../ui/DataList.js';
import { EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Modal } from '../../../ui/Modal.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { CounterFields, type CounterForm } from './counterUi.js';
import { t, tNode } from '../../../lib/i18n.js';

const DEFAULTS = { sort: 'name', order: 'asc', filterKeys: [] } as const;

/** "Call number" counters (see specs/14-counters.md). */
export function CountersPage() {
  const canEdit = useCan('editor');
  const tz = useTimezone();
  const [creating, setCreating] = useState(false);
  const { list, query, items, total, refreshing } = useDataList<CounterDto>(
    'counters',
    '/api/counters',
    DEFAULTS,
  );

  return (
    <>
      <PageHeading
        title={t('nav.counters')}
        actions={
          canEdit && (
            <Button icon={Plus} onClick={() => setCreating(true)}>
              {t('counters.new')}
            </Button>
          )
        }
      />
      <p className="mb-4 max-w-3xl text-sm text-gray-600">
        {tNode('counters.intro', { widget: <strong>{t('widgets.counter.name')}</strong> })}
      </p>

      <DataList
        loading={refreshing}
        toolbar={
          <SearchInput
            value={list.state.q}
            onChange={list.setQ}
            placeholder={t('counters.search')}
          />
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
            icon={Ticket}
            title={list.hasFilters ? t('counters.noneFound') : t('counters.empty')}
          >
            {!list.hasFilters && t('counters.emptyHint')}
          </EmptyState>
        ) : (
          <Table>
            <THead>
              <SortableTH column="name" {...list.state} onSort={list.toggleSort}>
                {t('fields.name')}
              </SortableTH>
              <SortableTH
                column="value"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                {t('counters.number')}
              </SortableTH>
              <TH>{t('counters.lastCall')}</TH>
              <SortableTH column="updatedAt" {...list.state} onSort={list.toggleSort}>
                {t('counters.updated')}
              </SortableTH>
            </THead>
            <tbody>
              {items.map((c) => (
                <TR key={c.id}>
                  <TD>
                    <Link
                      to={`/admin/counters/${c.id}`}
                      className="font-bold text-primary hover:underline"
                    >
                      {c.name}
                    </Link>
                  </TD>
                  <TD className="text-right text-lg font-extrabold tabular-nums">{c.value}</TD>
                  <TD>
                    {c.lastCall ? (
                      <>
                        <strong>{c.lastCall.number}</strong> · {c.lastCall.label}
                      </>
                    ) : (
                      <span className="text-gray-400">
                        {c.keepHistory ? '—' : t('counters.historyOff')}
                      </span>
                    )}
                  </TD>
                  <TD className="whitespace-nowrap">{formatDateTime(c.updatedAt, tz)}</TD>
                </TR>
              ))}
            </tbody>
          </Table>
        )}
      </DataList>

      <NewCounterModal open={creating} onClose={() => setCreating(false)} />
    </>
  );
}

function NewCounterModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const navigate = useNavigate();
  const [form, setForm] = useState<CounterForm>({ name: '', keepHistory: true, wrapAt: null });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const create = useMutation({
    mutationFn: (body: CounterInput) =>
      apiFetch<CounterDto>('/api/counters', { method: 'POST', body }),
    onSuccess: (c) => {
      void qc.invalidateQueries({ queryKey: ['counters'] });
      toast.success(t('counters.created'));
      onClose();
      void navigate(`/admin/counters/${c.id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const submit = () => {
    const parsed = counterInputSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    create.mutate(form);
  };
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t('counters.new')}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button loading={create.isPending} onClick={submit}>
            {t('common.create')}
          </Button>
        </>
      }
    >
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <CounterFields value={form} onChange={setForm} errors={errors} />
      </form>
    </Modal>
  );
}
