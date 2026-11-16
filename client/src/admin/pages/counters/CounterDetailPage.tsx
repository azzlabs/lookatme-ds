import {
  counterInputSchema,
  type CounterCallDto,
  type CounterDto,
  type CounterInput,
  type ListResponse,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, ExternalLink, History, KeyRound, RotateCcw, Save, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { formatDateTime } from '../../../lib/format.js';
import { errorMessage } from '../../../lib/forms.js';
import { useListParams } from '../../../lib/useListParams.js';
import { Button, ButtonLink } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { DataList, Pagination, SearchInput } from '../../../ui/DataList.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Checkbox, Field, Input } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { CopyButton, QrCode } from '../screens/screenUi.js';
import { callUrl } from './counterMeta.js';
import { CounterFields, type CounterForm } from './counterUi.js';

export function CounterDetailPage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ['counters', 'detail', id],
    queryFn: () => apiFetch<CounterDto>(`/api/counters/${id}`),
  });
  if (query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  return <CounterDetail key={query.data.id} counter={query.data} />;
}

function CounterDetail({ counter }: { counter: CounterDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const canEdit = useCan('editor');
  const tz = useTimezone();
  const [form, setForm] = useState<CounterForm>({
    name: counter.name,
    keepHistory: counter.keepHistory,
    wrapAt: counter.wrapAt,
  });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [resetOpen, setResetOpen] = useState(false);
  const url = callUrl(counter.publicToken);

  const refresh = (c: CounterDto) => {
    qc.setQueryData(['counters', 'detail', counter.id], c);
    void qc.invalidateQueries({ queryKey: ['counters'] });
  };
  const save = useMutation({
    mutationFn: (body: CounterInput) =>
      apiFetch<CounterDto>(`/api/counters/${counter.id}`, { method: 'PUT', body }),
    onSuccess: (c) => {
      refresh(c);
      toast.success('Contatore salvato');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const regenerate = useMutation({
    mutationFn: () =>
      apiFetch<CounterDto>(`/api/counters/${counter.id}/regenerate-token`, { method: 'POST' }),
    onSuccess: (c) => {
      refresh(c);
      toast.success('Nuovo link creato: quello vecchio non funziona più');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/counters/${counter.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['counters'] });
      toast.success('Contatore eliminato');
      void navigate('/admin/counters', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const onSave = () => {
    const parsed = counterInputSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(form);
  };

  return (
    <>
      <PageHeading
        title={counter.name}
        actions={
          <>
            <ButtonLink to="/admin/counters" variant="light" icon={ArrowLeft}>
              Contatori
            </ButtonLink>
            {canEdit && (
              <Button
                variant="danger"
                icon={Trash2}
                loading={remove.isPending}
                onClick={async () => {
                  if (
                    await confirm({
                      title: 'Eliminare il contatore?',
                      message: `"${counter.name}" e il suo storico verranno eliminati; i widget che lo usano mostreranno "Contatore non disponibile" e il link degli operatori smetterà di funzionare.`,
                      confirmLabel: 'Elimina',
                      variant: 'danger',
                    })
                  )
                    remove.mutate();
                }}
              >
                Elimina
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <Card>
            <CardHeader title="Numero attuale" />
            <CardBody className="text-center">
              <p className="text-7xl font-extrabold text-gray-800 tabular-nums">{counter.value}</p>
              <p className="mt-2 min-h-6 text-sm text-gray-500">
                {counter.lastCall
                  ? `Ultima chiamata: ${counter.lastCall.number} da ${counter.lastCall.label}, ${formatDateTime(counter.lastCall.at, tz)}`
                  : 'Nessuna chiamata registrata'}
              </p>
              {canEdit && (
                <Button
                  className="mt-4"
                  variant="warning"
                  icon={RotateCcw}
                  onClick={() => setResetOpen(true)}
                >
                  Azzera o imposta il numero
                </Button>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Pagina degli operatori" />
            <CardBody>
              <p className="mb-3 text-sm">
                Apri questo indirizzo sul telefono o sul computer di chi chiama i numeri. Alla prima
                apertura si imposta la targhetta (es. "Sportello 2"), poi basta un tasto. Chi
                conosce l'indirizzo può far avanzare il contatore.
              </p>
              <div className="mb-3 flex gap-2">
                <Input
                  readOnly
                  value={url}
                  onFocus={(e) => e.target.select()}
                  className="font-mono text-xs"
                  aria-label="Indirizzo della pagina degli operatori"
                />
                <CopyButton text={url} />
              </div>
              <div className="flex flex-wrap items-start gap-4">
                <QrCode value={url} />
                <div className="flex flex-col gap-2">
                  <a href={url} target="_blank" rel="noreferrer">
                    <Button size="sm" variant="light" icon={ExternalLink} tabIndex={-1}>
                      Apri la pagina
                    </Button>
                  </a>
                  {canEdit && (
                    <Button
                      size="sm"
                      variant="warning"
                      icon={KeyRound}
                      loading={regenerate.isPending}
                      onClick={async () => {
                        if (
                          await confirm({
                            title: 'Generare un nuovo link?',
                            message:
                              'Il link attuale smetterà di funzionare subito: andrà ridato agli operatori.',
                            confirmLabel: 'Genera',
                            variant: 'warning',
                          })
                        )
                          regenerate.mutate();
                      }}
                    >
                      Nuovo link
                    </Button>
                  )}
                </div>
              </div>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Impostazioni" />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <CounterFields value={form} onChange={setForm} errors={errors} />
                {canEdit && (
                  <Button
                    variant="info"
                    icon={Save}
                    split
                    loading={save.isPending}
                    onClick={onSave}
                  >
                    Salva
                  </Button>
                )}
              </fieldset>
            </CardBody>
          </Card>
        </div>

        <div>
          <CallsCard counter={counter} />
        </div>
      </div>

      <ResetModal
        open={resetOpen}
        onClose={() => setResetOpen(false)}
        counter={counter}
        onDone={refresh}
      />
    </>
  );
}

function ResetModal({
  open,
  onClose,
  counter,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  counter: CounterDto;
  onDone: (c: CounterDto) => void;
}) {
  const toast = useToast();
  const [value, setValue] = useState(0);
  const [clearHistory, setClearHistory] = useState(false);
  const reset = useMutation({
    mutationFn: () =>
      apiFetch<CounterDto>(`/api/counters/${counter.id}/reset`, {
        method: 'POST',
        body: { value, clearHistory },
      }),
    onSuccess: (c) => {
      onDone(c);
      toast.success(`Il contatore ora è a ${c.value}`);
      onClose();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Azzera o imposta il numero"
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          <Button variant="warning" loading={reset.isPending} onClick={() => reset.mutate()}>
            Imposta
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-gray-600">
        Gli schermi mostrano subito il nuovo numero; la prossima chiamata sarà il successivo.
      </p>
      <Field label="Nuovo numero">
        {(a) => (
          <Input
            {...a}
            type="number"
            min={0}
            value={value}
            onChange={(e) => setValue(Math.max(0, Math.round(Number(e.target.value) || 0)))}
            className="w-32"
          />
        )}
      </Field>
      {counter.keepHistory && (
        <Checkbox
          label="Svuota anche lo storico delle chiamate"
          checked={clearHistory}
          onChange={(e) => setClearHistory(e.target.checked)}
        />
      )}
    </Modal>
  );
}

function CallsCard({ counter }: { counter: CounterDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const list = useListParams('counter-calls', { sort: 'createdAt', order: 'desc', filterKeys: [] });
  const qs = new URLSearchParams({
    page: String(list.state.page),
    pageSize: String(list.state.pageSize),
    sort: list.state.sort,
    order: list.state.order,
    ...(list.state.q ? { q: list.state.q } : {}),
  });
  const calls = useQuery({
    queryKey: ['counters', 'calls', counter.id, qs.toString()],
    queryFn: () =>
      apiFetch<ListResponse<CounterCallDto>>(`/api/counters/${counter.id}/calls?${qs}`),
    placeholderData: (prev) => prev,
  });
  const clear = useMutation({
    mutationFn: () => apiFetch<void>(`/api/counters/${counter.id}/calls`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['counters'] });
      toast.success('Storico svuotato');
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const items = calls.data?.items ?? [];
  const total = calls.data?.total ?? 0;
  return (
    <Card>
      <CardHeader
        title={`Storico delle chiamate (${counter.callCount})`}
        actions={
          canEdit &&
          counter.callCount > 0 && (
            <Button
              size="sm"
              variant="light"
              icon={Trash2}
              loading={clear.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: 'Svuotare lo storico?',
                    message: 'Le chiamate registrate verranno eliminate; il numero attuale resta.',
                    confirmLabel: 'Svuota',
                    variant: 'danger',
                  })
                )
                  clear.mutate();
              }}
            >
              Svuota
            </Button>
          )
        }
      />
      {!counter.keepHistory && counter.callCount === 0 ? (
        <CardBody>
          <EmptyState icon={History} title="Storico non attivo">
            Attivalo nelle impostazioni per sapere chi ha chiamato quale numero.
          </EmptyState>
        </CardBody>
      ) : (
        <DataList
          loading={calls.isFetching && !calls.isPending}
          toolbar={
            <SearchInput value={list.state.q} onChange={list.setQ} placeholder="Cerca targhetta" />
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
          {calls.isPending ? (
            <div className="h-40" />
          ) : items.length === 0 ? (
            <EmptyState
              icon={History}
              title={list.state.q ? 'Nessuna chiamata trovata' : 'Ancora nessuna chiamata'}
            />
          ) : (
            <Table>
              <THead>
                <SortableTH
                  column="number"
                  {...list.state}
                  onSort={list.toggleSort}
                  className="text-right"
                >
                  Numero
                </SortableTH>
                <TH>Targhetta</TH>
                <SortableTH column="createdAt" {...list.state} onSort={list.toggleSort}>
                  Quando
                </SortableTH>
              </THead>
              <tbody>
                {items.map((c) => (
                  <TR key={c.id}>
                    <TD className="text-right font-extrabold tabular-nums">{c.number}</TD>
                    <TD>{c.label}</TD>
                    <TD className="whitespace-nowrap">{formatDateTime(c.at, tz)}</TD>
                  </TR>
                ))}
              </tbody>
            </Table>
          )}
        </DataList>
      )}
    </Card>
  );
}
