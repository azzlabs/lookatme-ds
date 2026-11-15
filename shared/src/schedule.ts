import { z } from 'zod';
import { boolParam, bulkSelectionSchema, listQuerySchema } from './api.js';
import { timeZoneOffsetMs, zonedDateTimeToEpoch } from './time.js';

/**
 * Programmazione: regole che, in certi giorni e orari, mettono in onda un canale
 * su uno schermo (vedi specs/11-programmazione.md).
 * Tutte le funzioni sono pure e usate identiche da player, server e dashboard.
 */

/** Giorni come bit: lun=1, mar=2, mer=4, gio=8, ven=16, sab=32, dom=64. */
export const ALL_DAYS = 127;
export const WEEKDAYS_MASK = 31;
export const WEEKEND_MASK = 96;
export const DAY_SHORT = ['L', 'M', 'M', 'G', 'V', 'S', 'D'] as const;
export const DAY_NAMES = [
  'lunedì',
  'martedì',
  'mercoledì',
  'giovedì',
  'venerdì',
  'sabato',
  'domenica',
] as const;

/** Bit di un giorno ISO (1 = lunedì … 7 = domenica). */
export const dayBit = (isoDay: number) => 1 << (isoDay - 1);

export interface ScheduleRule {
  id: number;
  channelId: number;
  priority: number;
  daysOfWeek: number;
  /** `HH:MM`; null = inizio giornata. */
  startTime: string | null;
  /** `HH:MM`; null = fine giornata. Se ≤ startTime la fascia attraversa la mezzanotte. */
  endTime: string | null;
  /** `YYYY-MM-DD` inclusi; null = senza limite. */
  startDate: string | null;
  endDate: string | null;
  isEnabled: boolean;
  updatedAt: number;
}

export interface Resolution {
  channelId: number | null;
  scheduleId: number | null;
  /** Prossimo istante in cui il risultato può cambiare. */
  until: number;
}

const DAY_MS = 86_400_000;
/** Orizzonte massimo per `until`: oltre si ricontrolla comunque. */
const HORIZON_DAYS = 8;

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const pad = (n: number) => String(n).padStart(2, '0');

/** Giorno di calendario come numero di giorni dall'epoca (in UTC, solo aritmetica). */
const dayNumber = (date: string) =>
  Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS;
const dayString = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** 1 = lunedì … 7 = domenica. */
const isoWeekday = (n: number) => ((new Date(n * DAY_MS).getUTCDay() + 6) % 7) + 1;

/** Data e minuti dall'inizio del giorno nel fuso `tz`. */
export function zonedParts(
  ms: number,
  tz: string,
): { day: number; date: string; minutes: number; weekday: number } {
  const local = new Date(ms + timeZoneOffsetMs(ms, tz));
  const date = local.toISOString().slice(0, 10);
  const day = dayNumber(date);
  return {
    day,
    date,
    minutes: local.getUTCHours() * 60 + local.getUTCMinutes(),
    weekday: isoWeekday(day),
  };
}

/** Fascia della regola in minuti dall'inizio del giorno di partenza (fine fino a 2880). */
function window(rule: ScheduleRule): { start: number; end: number } {
  const start = rule.startTime ? toMinutes(rule.startTime) : 0;
  let end = rule.endTime ? toMinutes(rule.endTime) : 1440;
  if (end <= start) end += 1440; // attraversa la mezzanotte (o 24 ore se uguali)
  return { start, end };
}

/** La regola "parte" nel giorno indicato (giorno della settimana e periodo di validità). */
function startsOn(rule: ScheduleRule, day: number): boolean {
  if (!(rule.daysOfWeek & dayBit(isoWeekday(day)))) return false;
  if (rule.startDate && day < dayNumber(rule.startDate)) return false;
  if (rule.endDate && day > dayNumber(rule.endDate)) return false;
  return true;
}

/** La regola è attiva nell'istante locale (giorno, minuti). */
export function ruleMatches(rule: ScheduleRule, day: number, minutes: number): boolean {
  if (!rule.isEnabled) return false;
  const { start, end } = window(rule);
  // Occorrenza partita oggi…
  if (startsOn(rule, day) && minutes >= start && minutes < end) return true;
  // …o partita ieri e che sconfina dopo la mezzanotte (appartiene al giorno di inizio).
  if (end > 1440 && startsOn(rule, day - 1) && minutes + 1440 < end) return true;
  return false;
}

/** `YYYY-MM-DD` spostata di `n` giorni. */
export const addDays = (date: string, n: number) => dayString(dayNumber(date) + n);

/** Giorno della settimana di una data: 1 = lunedì … 7 = domenica. */
export const weekdayOf = (date: string) => isoWeekday(dayNumber(date));

/**
 * Tratti (in minuti 0–1440) in cui la regola copre il giorno indicato, ignorando lo stato
 * attivo/sospeso: l'occorrenza partita quel giorno e la coda di quella partita il giorno prima.
 */
export function ruleSegmentsOnDay(
  rule: ScheduleRule,
  date: string,
): { start: number; end: number }[] {
  const day = dayNumber(date);
  const { start, end } = window(rule);
  const out: { start: number; end: number }[] = [];
  if (end > 1440 && startsOn(rule, day - 1)) out.push({ start: 0, end: end - 1440 });
  if (startsOn(rule, day)) out.push({ start, end: Math.min(end, 1440) });
  return out;
}

/** Ordine di precedenza: priorità, poi modifica più recente, poi id più alto. */
export function compareRules(a: ScheduleRule, b: ScheduleRule): number {
  return b.priority - a.priority || b.updatedAt - a.updatedAt || b.id - a.id;
}

/** Istante di un orario locale `minutes` (anche oltre 1440) a partire dal giorno `day`. */
function instant(day: number, minutes: number, tz: string): number {
  const d = day + Math.floor(minutes / 1440);
  const m = minutes % 1440;
  return zonedDateTimeToEpoch(`${dayString(d)}T${pad(Math.floor(m / 60))}:${pad(m % 60)}`, tz);
}

/**
 * Canale in onda nell'istante `now`.
 * Un orario che non esiste per il passaggio all'ora legale viene spostato avanti di un'ora
 * (come `Temporal`, disambiguazione "compatible").
 */
export function resolveChannel(
  now: number,
  tz: string,
  rules: ScheduleRule[],
  defaultChannelId: number | null,
): Resolution {
  const { day, minutes } = zonedParts(now, tz);
  const enabled = rules.filter((r) => r.isEnabled);
  const winner = enabled.filter((r) => ruleMatches(r, day, minutes)).sort(compareRules)[0];

  // Il risultato può cambiare solo a un inizio o fine di fascia, o a mezzanotte
  // (cambio di giorno della settimana o di periodo di validità).
  let until = now + HORIZON_DAYS * DAY_MS;
  for (let d = day - 1; d <= day + HORIZON_DAYS; d++) {
    const candidates = [instant(d, 0, tz)];
    for (const r of enabled) {
      if (!startsOn(r, d)) continue;
      const { start, end } = window(r);
      candidates.push(instant(d, start, tz), instant(d, end, tz));
    }
    for (const c of candidates) if (c > now && c < until) until = c;
    if (until < instant(d + 1, 0, tz)) break;
  }

  return winner
    ? { channelId: winner.channelId, scheduleId: winner.id, until }
    : { channelId: defaultChannelId, scheduleId: null, until };
}

export interface TimelineSegment {
  from: number;
  to: number;
  channelId: number | null;
  scheduleId: number | null;
}

/** Sequenza di ciò che va in onda tra `from` e `to` (segmenti consecutivi uniti). */
export function computeTimeline(
  from: number,
  to: number,
  tz: string,
  rules: ScheduleRule[],
  defaultChannelId: number | null,
): TimelineSegment[] {
  const out: TimelineSegment[] = [];
  let t = from;
  for (let guard = 0; t < to && guard < 10_000; guard++) {
    const r = resolveChannel(t, tz, rules, defaultChannelId);
    const end = Math.min(r.until, to);
    const last = out.at(-1);
    if (last && last.channelId === r.channelId && last.scheduleId === r.scheduleId) last.to = end;
    else out.push({ from: t, to: end, channelId: r.channelId, scheduleId: r.scheduleId });
    t = end;
  }
  return out;
}

/**
 * Regole che nel periodo hanno almeno un'occorrenza ma non vanno mai in onda,
 * perché sempre coperte da regole con precedenza maggiore.
 */
export function shadowedRules(
  from: number,
  to: number,
  tz: string,
  rules: ScheduleRule[],
): number[] {
  const timeline = computeTimeline(from, to, tz, rules, null);
  const winners = new Set(timeline.map((s) => s.scheduleId));
  const first = zonedParts(from, tz).day;
  const last = zonedParts(to, tz).day;
  return rules
    .filter((r) => r.isEnabled && !winners.has(r.id))
    .filter((r) => {
      for (let d = first - 1; d <= last; d++) if (startsOn(r, d)) return true;
      return false;
    })
    .map((r) => r.id);
}

/** Stato della regola rispetto a oggi (giorno locale `today`, `YYYY-MM-DD`). */
export function scheduleState(
  rule: Pick<ScheduleRule, 'startDate' | 'endDate'>,
  today: string,
): 'active' | 'future' | 'expired' {
  if (rule.endDate && rule.endDate < today) return 'expired';
  if (rule.startDate && rule.startDate > today) return 'future';
  return 'active';
}

/** Descrizione leggibile dei giorni: "Tutti i giorni", "Lun–ven", "L M G". */
export function describeDays(mask: number): string {
  if ((mask & ALL_DAYS) === ALL_DAYS) return 'Tutti i giorni';
  if (mask === WEEKDAYS_MASK) return 'Dal lunedì al venerdì';
  if (mask === WEEKEND_MASK) return 'Sabato e domenica';
  return DAY_NAMES.filter((_, i) => mask & (1 << i))
    .map((n) => n.slice(0, 3))
    .join(', ');
}

// ── Schemi API ──────────────────────────────────────────────────────────────

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Orario non valido (HH:MM)');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Data non valida');

export const scheduleInputSchema = z
  .object({
    channelId: z.number().int().positive('Scegli un canale'),
    name: z.string().trim().max(100).default(''),
    priority: z.number().int().min(-1000).max(1000).default(0),
    daysOfWeek: z.number().int().min(1, 'Scegli almeno un giorno').max(ALL_DAYS).default(ALL_DAYS),
    startTime: timeSchema.nullable().default(null),
    endTime: timeSchema.nullable().default(null),
    startDate: dateSchema.nullable().default(null),
    endDate: dateSchema.nullable().default(null),
    isEnabled: z.boolean().default(true),
  })
  .refine((s) => !s.startDate || !s.endDate || s.startDate <= s.endDate, {
    message: "La data di fine deve essere uguale o successiva a quella d'inizio",
    path: ['endDate'],
  });
export type ScheduleInput = z.input<typeof scheduleInputSchema>;

export interface ScheduleDto extends ScheduleRule {
  name: string;
  screen: { id: number; name: string };
  channel: { id: number; name: string };
  createdAt: number;
}

export const schedulesListQuerySchema = listQuerySchema(
  ['priority', 'name', 'startDate', 'updatedAt'],
  {
    defaultOrder: 'desc',
  },
).extend({
  screenId: z.coerce.number().int().positive().optional(),
  channelId: z.coerce.number().int().positive().optional(),
  state: z.enum(['active', 'future', 'expired']).optional(),
  enabled: boolParam.optional(),
});

export const schedulesBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('enable') }),
    z.object({ type: z.literal('disable') }),
    z.object({ type: z.literal('delete') }),
  ]),
});
export type SchedulesBulkInput = z.input<typeof schedulesBulkSchema>;

export const timelineQuerySchema = z
  .object({ from: dateSchema, to: dateSchema })
  .refine((q) => q.from <= q.to, { message: 'Intervallo non valido', path: ['to'] })
  .refine((q) => dayNumber(q.to) - dayNumber(q.from) <= 62, {
    message: 'Massimo 62 giorni',
    path: ['to'],
  });

export interface UpcomingChangeDto {
  screen: { id: number; name: string };
  at: number;
  channel: { id: number; name: string } | null;
  scheduleName: string | null;
}
