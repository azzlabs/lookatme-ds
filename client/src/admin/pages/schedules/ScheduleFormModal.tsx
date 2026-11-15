import {
  ALL_DAYS,
  DAY_NAMES,
  DAY_SHORT,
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

export interface ScheduleDraft {
  /** Regola esistente da modificare, oppure valori iniziali di una nuova. */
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

/** Creazione e modifica di una regola di programmazione. */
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
  // Inizializza il form ogni volta che si apre per una regola diversa.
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
      setErrors({ screenId: 'Scegli uno schermo' });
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
      title={draft.rule ? 'Modifica programmazione' : 'Nuova programmazione'}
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
                    title: 'Eliminare la regola?',
                    message:
                      'Lo schermo tornerà al canale predefinito negli orari che la regola copriva.',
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
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          <Button variant="info" loading={save.isPending} onClick={submit}>
            Salva
          </Button>
        </>
      }
    >
      {(save.error || remove.error) && (
        <Alert tone="danger">{errorMessage(save.error ?? remove.error)}</Alert>
      )}
      {!draft.rule && !draft.screenId && (
        <Field label="Schermo" required error={errors.screenId}>
          {(a) => (
            <Select
              {...a}
              value={form.screenId ?? ''}
              onChange={(e) => set({ screenId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Scegli uno schermo…</option>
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
        <Field label="Canale" required error={errors.channelId}>
          {(a) => (
            <Select
              {...a}
              value={form.channelId ?? ''}
              onChange={(e) => set({ channelId: e.target.value ? Number(e.target.value) : null })}
            >
              <option value="">Scegli un canale…</option>
              {(channels.data?.items ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Nome" hint="Es. “Menu colazione”.">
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

      <Field label="Giorni" error={errors.daysOfWeek}>
        {() => (
          <div className="flex flex-wrap items-center gap-1">
            {DAY_SHORT.map((d, i) => {
              const on = !!(form.daysOfWeek & (1 << i));
              return (
                <button
                  key={i}
                  type="button"
                  aria-pressed={on}
                  title={DAY_NAMES[i]}
                  aria-label={DAY_NAMES[i]}
                  onClick={() => set({ daysOfWeek: form.daysOfWeek ^ (1 << i) })}
                  className={cn(
                    'size-9 rounded-full border text-sm font-bold transition-colors',
                    on
                      ? 'border-primary bg-primary text-white'
                      : 'border-gray-400 bg-white text-gray-600 hover:bg-gray-100',
                  )}
                >
                  {d}
                </button>
              );
            })}
            <span className="ml-2 flex gap-1 text-sm">
              <Button size="sm" variant="link" className="px-1" onClick={() => preset(ALL_DAYS)}>
                Tutti
              </Button>
              <Button
                size="sm"
                variant="link"
                className="px-1"
                onClick={() => preset(WEEKDAYS_MASK)}
              >
                Lun–ven
              </Button>
              <Button
                size="sm"
                variant="link"
                className="px-1"
                onClick={() => preset(WEEKEND_MASK)}
              >
                Weekend
              </Button>
            </span>
          </div>
        )}
      </Field>

      <div className="mb-3">
        <Switch
          label="Tutto il giorno"
          checked={form.allDay}
          onChange={(v) => set({ allDay: v })}
        />
      </div>
      {!form.allDay && (
        <div className="grid gap-x-4 sm:grid-cols-2">
          <Field label="Dalle" error={errors.startTime}>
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
            label="Alle (escluso)"
            error={errors.endTime}
            hint={
              crosses
                ? 'Finisce il giorno dopo: la parte dopo mezzanotte appartiene al giorno di inizio.'
                : undefined
            }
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
        <Field label="Dal giorno" hint="Vuoto = da sempre." error={errors.startDate}>
          {(a) => (
            <Input
              {...a}
              type="date"
              value={form.startDate}
              onChange={(e) => set({ startDate: e.target.value })}
            />
          )}
        </Field>
        <Field label="Al giorno (incluso)" hint="Vuoto = senza scadenza." error={errors.endDate}>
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
          label="Priorità"
          hint="Se due regole si sovrappongono vince la priorità più alta."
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
            label="Regola attiva"
            checked={form.isEnabled}
            onChange={(v) => set({ isEnabled: v })}
          />
        </div>
      </div>
    </Modal>
  );
}
