import {
  ALL_DAYS,
  DAY_KEYS,
  scheduleInputSchema,
  WEEKDAYS_MASK,
  WEEKEND_MASK,
  type ListResponse,
  type ScheduleDto,
  type ScheduleInput,
  type ScreenDto,
} from '@lookatme/shared';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Trash2 } from 'lucide-react';
import { useState } from 'react';
import { apiFetch } from '../../../lib/api.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert } from '../../../ui/Feedback.js';
import { Field, Input, Select, Switch } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { useChannelOptions } from '../screens/screenMeta.js';
import { t } from '../../../lib/i18n.js';

export interface ScheduleDraft {
  /** Existing rule to edit, or initial values of a new one. */
  rule?: ScheduleDto;
  screenId?: number;
  initial?: Partial<ScheduleInput>;
}

interface FormState {
  screenId: number | null;
  channelId: number | null;
  name: string;
  priority: number;
  daysOfWeek: number;
  allDay: boolean;
  startTime: string;
  endTime: string;
  startDate: string;
  endDate: string;
  isEnabled: boolean;
}

function toForm(d: ScheduleDraft): FormState {
  const src = d.rule ?? d.initial ?? {};
  const startTime = src.startTime ?? null;
  const endTime = src.endTime ?? null;
  return {
    screenId: d.rule?.screen.id ?? d.screenId ?? null,
    channelId: src.channelId ?? null,
    name: src.name ?? '',
    priority: src.priority ?? 0,
    daysOfWeek: src.daysOfWeek ?? ALL_DAYS,
    allDay: !startTime && !endTime,
    startTime: startTime ?? '08:00',
    endTime: endTime ?? '12:00',
    startDate: src.startDate ?? '',
    endDate: src.endDate ?? '',
    isEnabled: src.isEnabled ?? true,
  };
}

/** Creation and editing of a schedule rule. */
export function ScheduleFormModal({
  draft,
  onClose,
  onSaved,
}: {
  draft: ScheduleDraft | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const confirm = useConfirm();
  const channels = useChannelOptions();
  const screens = useQuery({
    queryKey: ['screens', 'options'],
    queryFn: () => apiFetch<ListResponse<ScreenDto>>('/api/screens?pageSize=100&sort=name'),
    enabled: !!draft && !draft.rule && !draft.screenId,
  });
  const [form, setForm] = useState<FormState | null>(null);
  const [lastDraft, setLastDraft] = useState<ScheduleDraft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  // Initializes the form every time it opens for a different rule.
  if (draft !== lastDraft) {
    setLastDraft(draft);
    setForm(draft ? toForm(draft) : null);
    setErrors({});
  }

  const save = useMutation({
    mutationFn: (body: ScheduleInput) =>
      draft?.rule
        ? apiFetch<ScheduleDto>(`/api/schedules/${draft.rule.id}`, { method: 'PUT', body })
        : apiFetch<ScheduleDto>(`/api/screens/${form!.screenId}/schedules`, {
            method: 'POST',
            body,
          }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });
  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/schedules/${draft!.rule!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      onSaved();
      onClose();
    },
  });

  if (!draft || !form) return null;
  const set = (p: Partial<FormState>) => setForm({ ...form, ...p });
  const crosses = !form.allDay && form.endTime <= form.startTime;

  const submit = () => {
    if (!form.screenId) {
      setErrors({ screenId: t('schedules.chooseScreen') });
      return;
    }
    const body = {
      channelId: form.channelId ?? 0,
      name: form.name,
      priority: form.priority,
      daysOfWeek: form.daysOfWeek,
      startTime: form.allDay ? null : form.startTime,
      endTime: form.allDay ? null : form.endTime,
      startDate: form.startDate || null,
      endDate: form.endDate || null,
      isEnabled: form.isEnabled,
    };
    const parsed = scheduleInputSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])));
      return;
    }
    setErrors({});
    save.mutate(body);
  };

  const preset = (mask: number) => set({ daysOfWeek: mask });

  return (
    <Modal
      open
      onClose={onClose}
      title={draft.rule ? t('schedules.editTitle') : t('schedules.newTitle')}
      footer={
        <>
          {draft.rule && (
            <Button
              variant="link"
              icon={Trash2}
              className="mr-auto text-danger"
              loading={remove.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: t('schedules.deleteTitle'),
                    message: t('schedules.deleteMessage'),
                    confirmLabel: t('common.delete'),
                    variant: 'danger',
                  })
                )
                  remove.mutate();
              }}
            >
              {t('common.delete')}
            </Button>
          )}
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="info" loading={save.isPending} onClick={submit}>
            {t('common.save')}
          </Button>
        </>
      }
    >
      {(save.error || remove.error) && (
        <Alert tone="danger">{errorMessage(save.error ?? remove.error)}</Alert>
      )}
      {!draft.rule && !draft.screenId && (
        <Field label={t('fields.screen')} required error={errors.screenId}>
          {(a) => (
            <Select
              {...a}
              value={form.screenId ?? ''}
              onChange={(e) => set({ screenId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{t('schedules.chooseScreenOption')}</option>
              {(screens.data?.items ?? []).map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
      )}
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t('fields.channel')} required error={errors.channelId}>
          {(a) => (
            <Select
              {...a}
              value={form.channelId ?? ''}
              onChange={(e) => set({ channelId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">{t('schedules.chooseChannelOption')}</option>
              {(channels.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('fields.name')} hint={t('schedules.nameHint')}>
          {(a) => (
            <Input
              {...a}
              value={form.name}
              maxLength={100}
              onChange={(e) => set({ name: e.target.value })}
            />
          )}
        </Field>
      </div>

      <Field label={t('schedules.days')} error={errors.daysOfWeek}>
        {() => (
          <div className="flex flex-wrap items-center gap-1">
            {DAY_KEYS.map((d, i) => {
              const on = !!(form.daysOfWeek & (1 << i));
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  title={t(`days.long.${d}`)}
                  aria-label={t(`days.long.${d}`)}
                  onClick={() => set({ daysOfWeek: form.daysOfWeek ^ (1 << i) })}
                  className={cn(
                    'size-9 rounded-full border text-sm font-bold transition-colors',
                    on
                      ? 'border-primary bg-primary text-white'
                      : 'border-gray-400 bg-white text-gray-600 hover:bg-gray-100',
                  )}
                >
                  {t(`days.initial.${d}`)}
                </button>
              );
            })}
            <span className="ml-2 flex gap-1 text-sm">
              <Button size="sm" variant="link" className="px-1" onClick={() => preset(ALL_DAYS)}>
                {t('schedules.allDays')}
              </Button>
              <Button
                size="sm"
                variant="link"
                className="px-1"
                onClick={() => preset(WEEKDAYS_MASK)}
              >
                {t('schedules.monFri')}
              </Button>
              <Button
                size="sm"
                variant="link"
                className="px-1"
                onClick={() => preset(WEEKEND_MASK)}
              >
                {t('schedules.weekend')}
              </Button>
            </span>
          </div>
        )}
      </Field>

      <div className="mb-3">
        <Switch
          label={t('schedules.allDay')}
          checked={form.allDay}
          onChange={(v) => set({ allDay: v })}
        />
      </div>
      {!form.allDay && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label={t('schedules.fromTime')} error={errors.startTime}>
            {(a) => (
              <Input
                {...a}
                type="time"
                value={form.startTime}
                onChange={(e) => set({ startTime: e.target.value })}
              />
            )}
          </Field>
          <Field
            label={t('schedules.toTimeExcluded')}
            error={errors.endTime}
            hint={crosses ? t('schedules.crossesHint') : undefined}
          >
            {(a) => (
              <Input
                {...a}
                type="time"
                value={form.endTime}
                onChange={(e) => set({ endTime: e.target.value })}
              />
            )}
          </Field>
        </div>
      )}

      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field
          label={t('schedules.fromDay')}
          hint={t('schedules.fromDayHint')}
          error={errors.startDate}
        >
          {(a) => (
            <Input
              {...a}
              type="date"
              value={form.startDate}
              onChange={(e) => set({ startDate: e.target.value })}
            />
          )}
        </Field>
        <Field label={t('schedules.toDay')} hint={t('schedules.toDayHint')} error={errors.endDate}>
          {(a) => (
            <Input
              {...a}
              type="date"
              value={form.endDate}
              onChange={(e) => set({ endDate: e.target.value })}
            />
          )}
        </Field>
      </div>

      <div className="grid items-end gap-x-4 sm:grid-cols-2">
        <Field
          label={t('schedules.priority')}
          hint={t('schedules.priorityHint')}
          error={errors.priority}
          className="mb-0"
        >
          {(a) => (
            <Input
              {...a}
              type="number"
              step={1}
              value={form.priority}
              onChange={(e) => set({ priority: Math.round(Number(e.target.value) || 0) })}
            />
          )}
        </Field>
        <div className="pb-2">
          <Switch
            label={t('schedules.ruleEnabled')}
            checked={form.isEnabled}
            onChange={(v) => set({ isEnabled: v })}
          />
        </div>
      </div>
    </Modal>
  );
}
