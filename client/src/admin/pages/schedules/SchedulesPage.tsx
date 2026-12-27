import {
  addDays,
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
import { describeDays, t } from '../../../lib/i18n.js';

const DEFAULTS = {
  sort: 'priority',
  order: 'desc',
  filterKeys: ['screenId', 'channelId', 'state', 'enabled'],
} as const;
const STATE_OPTIONS: FilterOption[] = [
  { value: 'active', label: t('schedules.stateActive') },
  { value: 'future', label: t('schedules.stateFuture') },
  { value: 'expired', label: t('schedules.stateExpired') },
];
const ENABLED_OPTIONS: FilterOption[] = [
  { value: 'true', label: t('schedules.enabledYes') },
  { value: 'false', label: t('schedules.enabledNo') },
];
const STATE_BADGE: Record<string, { tone: Tone; label: string }> = {
  active: { tone: 'success', label: t('schedules.stateActive') },
  future: { tone: 'info', label: t('schedules.badgeFuture') },
  expired: { tone: 'light', label: t('schedules.badgeExpired') },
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

  // All rules of the chosen screen (for calendar and warnings), not just the list page.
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
      toast.success(t('schedules.updatedMany', { count: res.affected }));
      selection.clear();
      refresh();
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const chips = chipsFromParams(list, {
    screenId: { name: t('fields.screen'), options: screenOptions },
    channelId: { name: t('fields.channel'), options: channelOptions },
    state: { name: t('schedules.period'), options: STATE_OPTIONS },
    enabled: { name: t('fields.status'), options: ENABLED_OPTIONS },
  });

  return (
    <>
      <PageHeading
        title={t('nav.schedules')}
        actions={
          <>
            <Select
              aria-label={t('fields.screen')}
              value={screenId ?? ''}
              onChange={(e) => list.setFilter('screenId', e.target.value ? [e.target.value] : [])}
              className="w-56"
            >
              <option value="">{t('dashboard.allScreens')}</option>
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
                {t('schedules.newRule')}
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
                {t('schedules.weekOf')}{' '}
                <Link to={`/admin/screens/${screen.id}`} className="hover:underline">
                  {screen.name}
                </Link>
              </span>
            }
            actions={
              <div className="flex items-center gap-1 text-sm">
                <IconButton
                  icon={ChevronLeft}
                  label={t('schedules.previousWeek')}
                  onClick={() => setWeekStart(addDays(weekStart, -7))}
                />
                <Button
                  size="sm"
                  variant="light"
                  onClick={() => setWeekStart(addDays(today, 1 - weekdayOf(today)))}
                >
                  {t('schedules.today')}
                </Button>
                <IconButton
                  icon={ChevronRight}
                  label={t('schedules.nextWeek')}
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
                <span>{t('schedules.calendarHelp1')}</span>
                <span>{t('schedules.calendarHelp2')}</span>
                <span>{t('schedules.calendarHelp3')}</span>
              </div>
            </>
          )}
        </Card>
      ) : (
        <Alert tone="info">{t('schedules.chooseScreenForCalendar')}</Alert>
      )}

      {query.error && <Alert tone="danger">{errorMessage(query.error)}</Alert>}
      <DataList
        loading={refreshing}
        toolbar={
          <>
            <SearchInput
              value={list.state.q}
              onChange={list.setQ}
              placeholder={t('schedules.searchPlaceholder')}
            />
            <FilterMenu
              label={t('fields.channel')}
              single
              options={channelOptions}
              values={list.state.filters.channelId ?? []}
              onChange={(v) => list.setFilter('channelId', v)}
            />
            <FilterMenu
              label={t('schedules.period')}
              single
              options={STATE_OPTIONS}
              values={list.state.filters.state ?? []}
              onChange={(v) => list.setFilter('state', v)}
            />
            <FilterMenu
              label={t('fields.status')}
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
            <BulkActionBar selection={selection} total={total} entity="schedules">
              <Button
                size="sm"
                variant="light"
                icon={ToggleRight}
                onClick={() => bulk.mutate({ type: 'enable' })}
              >
                {t('channelEditor.enable')}
              </Button>
              <Button
                size="sm"
                variant="light"
                icon={ToggleLeft}
                onClick={() => bulk.mutate({ type: 'disable' })}
              >
                {t('schedules.suspend')}
              </Button>
              <Button
                size="sm"
                variant="danger"
                icon={Trash2}
                onClick={async () => {
                  if (
                    await confirm({
                      title: t('schedules.deleteManyTitle'),
                      message: t('schedules.deleteManyMessage', { count: selection.count }),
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
            icon={CalendarClock}
            title={list.hasFilters ? t('schedules.emptyFiltered') : t('schedules.empty')}
          >
            {!list.hasFilters && t('schedules.emptyHint')}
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
                {t('schedules.rule')}
              </SortableTH>
              {!screenId && <TH>{t('fields.screen')}</TH>}
              <TH>{t('dashboard.when')}</TH>
              <SortableTH column="startDate" {...list.state} onSort={list.toggleSort}>
                {t('schedules.period')}
              </SortableTH>
              <SortableTH
                column="priority"
                {...list.state}
                onSort={list.toggleSort}
                className="text-right"
              >
                {t('schedules.priority')}
              </SortableTH>
              <TH>{t('fields.status')}</TH>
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
                          <Badge tone="secondary">{t('schedules.suspended')}</Badge>
                        )}
                        {shadowed.has(s.id) && (
                          <span title={t('schedules.shadowedTitle')} className="text-warning">
                            <TriangleAlert
                              className="size-4"
                              aria-label={t('schedules.neverOnAir')}
                            />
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
          toast.success(t('schedules.saved'));
          refresh();
        }}
      />
    </>
  );
}
