import {
  addDays,
  describeDays,
  scheduleState,
  shadowedRules,
  weekdayOf,
  zonedDayStart,
  zonedParts,
  type BulkResult,
  type ListResponse,
  type ScheduleDto,
  type SchedulesBulkInput,
  type ScreenDto,
  type TimelineSegment,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Plus,
  ToggleLeft,
  ToggleRight,
  Trash2,
  TriangleAlert,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { errorMessage } from '../../../lib/forms.js';
import { useDataList } from '../../../lib/useDataList.js';
import { Button, IconButton } from '../../../ui/Button.js';
import { Card, CardHeader } from '../../../ui/Card.js';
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
import { Alert, Badge, EmptyState, PageHeading, type Tone } from '../../../ui/Feedback.js';
import { Select } from '../../../ui/Form.js';
import { Spinner } from '../../../ui/Spinner.js';
import { SortableTH, Table, TD, TH, THead, TR } from '../../../ui/Table.js';
import { useToast } from '../../../ui/Toast.js';
import { useChannelOptions } from '../screens/screenMeta.js';
import { channelColor, describeHours, describePeriod } from './scheduleMeta.js';
import { ScheduleFormModal, type ScheduleDraft } from './ScheduleFormModal.js';
import { WeekCalendar } from './WeekCalendar.js';

const DEFAULTS = {
  sort: 'priority',
  order: 'desc',
  filterKeys: ['screenId', 'channelId', 'state', 'enabled'],
} as const;
const STATE_OPTIONS: FilterOption[] = [
  { value: 'active', label: 'In corso' },
  { value: 'future', label: 'Future' },
  { value: 'expired', label: 'Scadute' },
];
const ENABLED_OPTIONS: FilterOption[] = [
  { value: 'true', label: 'Attive' },
  { value: 'false', label: 'Sospese' },
];
const STATE_BADGE: Record<string, { tone: Tone; label: string }> = {
  active: { tone: 'success', label: 'In corso' },
  future: { tone: 'info', label: 'Futura' },
  expired: { tone: 'light', label: 'Scaduta' },
};

export function SchedulesPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const tz = useTimezone();
  const canEdit = useCan('editor');
  const channels = useChannelOptions();
  const screens = useQuery({
    queryKey: ['screens', 'options'],
    queryFn: () => apiFetch<ListResponse<ScreenDto>>('/api/screens?pageSize=100&sort=name'),
  });
  const { list, query, items, total, selection, refreshing } = useDataList<ScheduleDto>(
    'schedules',
    '/api/schedules',
    DEFAULTS,
  );
  const screenId = list.state.filters.screenId?.[0] ? Number(list.state.filters.screenId[0]) : null;
  const screen = screens.data?.items.find((s) => s.id === screenId) ?? null;
  const [openedAt] = useState(() => Date.now());
  const today = zonedParts(openedAt, tz).date;
  const [weekStart, setWeekStart] = useState(() => addDays(today, 1 - weekdayOf(today)));
  const [draft, setDraft] = useState<ScheduleDraft | null>(null);

  // Tutte le regole dello schermo scelto (per calendario e avvisi), non solo la pagina della lista.
  const screenRules = useQuery({
    queryKey: ['schedules', 'screen', screenId],
    queryFn: () =>
      apiFetch<ListResponse<ScheduleDto>>(`/api/schedules?screenId=${screenId}&pageSize=100`),
    enabled: screenId !== null,
  });
  const timeline = useQuery({
    queryKey: ['schedules', 'timeline', screenId, weekStart],
    queryFn: () =>
      apiFetch<TimelineSegment[]>(
        `/api/screens/${screenId}/timeline?from=${weekStart}&to=${addDays(weekStart, 6)}`,
      ),
    enabled: screenId !== null,
  });
  const rules = useMemo(() => screenRules.data?.items ?? [], [screenRules.data]);
  const shadowed = useMemo(() => {
    const from = zonedDayStart(today, tz);
    return new Set(shadowedRules(from, from + 28 * 86_400_000, tz, rules));
  }, [rules, today, tz]);

  const channelNames = new Map((channels.data?.items ?? []).map((c) => [c.id, c.name]));
  const screenOptions: FilterOption[] = (screens.data?.items ?? []).map((s) => ({
    value: String(s.id),
    label: s.name,
  }));
  const channelOptions: FilterOption[] = (channels.data?.items ?? []).map((c) => ({
    value: String(c.id),
    label: c.name,
  }));

  const refresh = () => {
    void qc.invalidateQueries({ queryKey: ['schedules'] });
    void qc.invalidateQueries({ queryKey: ['screens'] });
  };
  const bulk = useMutation({
    mutationFn: (action: SchedulesBulkInput['action']) =>
      apiFetch<BulkResult>('/api/schedules/bulk', {
        method: 'POST',
        body: { selection: selection.toBulk(), action },
      }),
    onSuccess: (res) => {
      toast.success(`${res.affected} regole aggiornate`);
      selection.clear();
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    screenId: { name: 'Schermo', options: screenOptions },
    channelId: { name: 'Canale', options: channelOptions },
    state: { name: 'Periodo', options: STATE_OPTIONS },
    enabled: { name: 'Stato', options: ENABLED_OPTIONS },
  });

  return (
    <>
      <PageHeading
        title="Programmazione"
        actions={
          <>
            <Select
              aria-label="Schermo"
              value={screenId ?? ''}
              onChange={(e) => list.setFilter('screenId', e.target.value ? [e.target.value] : [])}
              className="w-56"
            >
              <option value="">Tutti gli schermi</option>
              {(screens.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
            {canEdit && (
              <Button
                icon={Plus}
                split
                onClick={() => setDraft({ screenId: screenId ?? undefined })}
              >
                Nuova regola
              </Button>
            )}
          </>
        }
      />

      {screen ? (
        <Card>
          <CardHeader
            title={
              <span>
                Settimana di{' '}
                <Link to={`/admin/screens/${screen.id}`} className="hover:underline">
                  {screen.name}
                </Link>
              </span>
            }
            actions={
              <div className="flex items-center gap-1 text-sm">
                <IconButton
                  icon={ChevronLeft}
                  label="Settimana precedente"
                  onClick={() => setWeekStart(addDays(weekStart, -7))}
                />
                <Button
                  size="sm"
                  variant="light"
                  onClick={() => setWeekStart(addDays(today, 1 - weekdayOf(today)))}
                >
                  Oggi
                </Button>
                <IconButton
                  icon={ChevronRight}
                  label="Settimana successiva"
                  onClick={() => setWeekStart(addDays(weekStart, 7))}
                />
              </div>
            }
          />
          {screenRules.isPending || timeline.isPending ? (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          ) : (
            <>
              <WeekCalendar
                weekStart={weekStart}
                today={today}
                tz={tz}
                rules={rules}
                timeline={timeline.data ?? []}
                channelNames={channelNames}
                shadowed={shadowed}
                readOnly={!canEdit}
                onCreate={(date, hour) =>
                  setDraft({
                    screenId: screen.id,
                    initial: {
                      daysOfWeek: 1 << (weekdayOf(date) - 1),
                      startTime: `${String(hour).padStart(2, '0')}:00`,
                      endTime: `${String((hour + 1) % 24).padStart(2, '0')}:00`,
                      channelId: screen.defaultChannel?.id,
                    },
                  })
                }
                onEdit={(rule) => setDraft({ rule })}
              />
              <div className="flex flex-wrap gap-x-6 gap-y-1 border-t border-border px-5 py-2 text-xs text-gray-500">
                <span>
                  Clicca su uno spazio vuoto per creare una regola, su un blocco per modificarla.
                </span>
                <span>
                  La fascia sottile a destra di ogni giorno è ciò che va davvero in onda (chiara =
                  canale predefinito).
                </span>
                <span>Bordo tratteggiato = regola sempre coperta da altre.</span>
              </div>
            </>
          )}
        </Card>
      ) : (
        <Alert tone="info">
          Scegli uno schermo in alto per vedere il calendario della settimana.
        </Alert>
      )}

      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <>
            <SearchInput
              value={list.state.q}
              onChange={list.setQ}
              placeholder="Cerca per nome o canale"
            />
            <FilterMenu
              label="Canale"
              single
              options={channelOptions}
              values={list.state.filters.channelId ?? []}
              onChange={(v) => list.setFilter('channelId', v)}
            />
            <FilterMenu
              label="Periodo"
              single
              options={STATE_OPTIONS}
              values={list.state.filters.state ?? []}
              onChange={(v) => list.setFilter('state', v)}
            />
            <FilterMenu
              label="Stato"
              single
              options={ENABLED_OPTIONS}
              values={list.state.filters.enabled ?? []}
              onChange={(v) => list.setFilter('enabled', v)}
            />
          </>
        }
        chips={<FilterChips chips={chips} onClearAll={list.clearFilters} />}
        bulkBar={
          canEdit && (
            <BulkActionBar selection={selection} total={total} noun={['regola', 'regole']} feminine>
              <Button
                size="sm"
                variant="light"
                icon={ToggleRight}
                onClick={() => bulk.mutate({ type: 'enable' })}
              >
                Attiva
              </Button>
              <Button
                size="sm"
                variant="light"
                icon={ToggleLeft}
                onClick={() => bulk.mutate({ type: 'disable' })}
              >
                Sospendi
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                onClick={async () => {
                  if (
                    await confirm({
                      title: 'Eliminare le regole selezionate?',
                      message: `${selection.count} regole verranno eliminate.`,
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
            icon={CalendarClock}
            title={list.hasFilters ? 'Nessuna regola per questi filtri' : 'Nessuna programmazione'}
          >
            {!list.hasFilters && 'Senza regole ogni schermo mostra il suo canale predefinito.'}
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
                Regola
              </SortableTH>
              {!screenId && <TH>Schermo</TH>}
              <TH>Quando</TH>
              <SortableTH column="startDate" {...list.state} onSort={list.toggleSort}>
                Periodo
              </SortableTH>
              <SortableTH
                column="priority"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                Priorità
              </SortableTH>
              <TH>Stato</TH>
            </THead>
            <tbody>
              {items.map((s) => {
                const state = STATE_BADGE[scheduleState(s, today)]!;
                return (
                  <TR key={s.id} selected={selection.isSelected(s.id)}>
                    {canEdit && (
                      <TD>
                        <SelectRowCheckbox
                          selection={selection}
                          id={s.id}
                          label={s.name || s.channel.name}
                        />
                      </TD>
                    )}
                    <TD>
                      <button
                        type="button"
                        onClick={() => setDraft({ rule: s })}
                        className="flex items-center gap-2 text-left hover:underline"
                      >
                        <span
                          className="size-3 shrink-0 rounded-full"
                          style={{ background: channelColor(s.channel.id) }}
                        />
                        <span>
                          <span className="block font-bold text-gray-800">
                            {s.name || s.channel.name}
                          </span>
                          {s.name && (
                            <span className="block text-sm text-gray-500">{s.channel.name}</span>
                          )}
                        </span>
                      </button>
                    </TD>
                    {!screenId && (
                      <TD>
                        <Link
                          to={`/admin/schedules?screenId=${s.screen.id}`}
                          className="text-primary hover:underline"
                        >
                          {s.screen.name}
                        </Link>
                      </TD>
                    )}
                    <TD className="text-sm">
                      <div>{describeDays(s.daysOfWeek)}</div>
                      <div className="text-gray-500">{describeHours(s)}</div>
                    </TD>
                    <TD className="text-sm whitespace-nowrap">{describePeriod(s)}</TD>
                    <TD className="text-right">{s.priority}</TD>
                    <TD>
                      <div className="flex flex-wrap items-center gap-1">
                        {s.isEnabled ? (
                          <Badge tone={state.tone}>{state.label}</Badge>
                        ) : (
                          <Badge tone="secondary">Sospesa</Badge>
                        )}
                        {shadowed.has(s.id) && (
                          <span
                            title="Nelle prossime 4 settimane è sempre coperta da regole con priorità più alta"
                            className="text-warning"
                          >
                            <TriangleAlert className="size-4" aria-label="Mai in onda" />
                          </span>
                        )}
                      </div>
                    </TD>
                  </TR>
                );
              })}
            </tbody>
          </Table>
        )}
      </DataList>

      <ScheduleFormModal
        draft={draft}
        onClose={() => setDraft(null)}
        onSaved={() => {
          toast.success('Programmazione salvata');
          refresh();
        }}
      />
    </>
  );
}
