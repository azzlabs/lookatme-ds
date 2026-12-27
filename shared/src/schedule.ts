import { z } from 'zod';
import { boolParam, bulkSelectionSchema, listQuerySchema } from './api.js';
import type { Translator } from './i18n/index.js';
import { timeZoneOffsetMs, zonedDateTimeToEpoch } from './time.js';

/**
 * Scheduling: rules that, on certain days and times, put a channel on air
 * on a screen (see specs/11-scheduling.md).
 * All functions are pure and used identically by player, server and dashboard.
 */

/** Days as bits: Mon=1, Tue=2, Wed=4, Thu=8, Fri=16, Sat=32, Sun=64. */
export const ALL_DAYS = 127;
export const WEEKDAYS_MASK = 31;
export const WEEKEND_MASK = 96;
/**
 * Days of the week from Monday. Labels: translation keys `days.long.<day>`,
 * `days.short.<day>` (3 letters) and `days.initial.<day>`.
 */
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'] as const;

/** Bit of an ISO day (1 = Monday … 7 = Sunday). */
export const dayBit = (isoDay: number) => 1 << (isoDay - 1);

export interface ScheduleRule {
  id: number;
  channelId: number;
  priority: number;
  daysOfWeek: number;
  /** `HH:MM`; null = start of the day. */
  startTime: string | null;
  /** `HH:MM`; null = end of the day. If ≤ startTime the window crosses midnight. */
  endTime: string | null;
  /** `YYYY-MM-DD` inclusive; null = unbounded. */
  startDate: string | null;
  endDate: string | null;
  isEnabled: boolean;
  updatedAt: number;
}

export interface Resolution {
  channelId: number | null;
  scheduleId: number | null;
  /** Next instant at which the result may change. */
  until: number;
}

const DAY_MS = 86_400_000;
/** Maximum horizon for `until`: beyond it we check again anyway. */
const HORIZON_DAYS = 8;

const toMinutes = (hhmm: string) => Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3, 5));
const pad = (n: number) => String(n).padStart(2, '0');

/** Calendar day as the number of days since the epoch (in UTC, arithmetic only). */
const dayNumber = (date: string) =>
  Date.UTC(+date.slice(0, 4), +date.slice(5, 7) - 1, +date.slice(8, 10)) / DAY_MS;
const dayString = (n: number) => new Date(n * DAY_MS).toISOString().slice(0, 10);
/** 1 = Monday … 7 = Sunday. */
const isoWeekday = (n: number) => ((new Date(n * DAY_MS).getUTCDay() + 6) % 7) + 1;

/** Date and minutes since the start of the day in time zone `tz`. */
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

/** The rule's window in minutes from the start of the starting day (end up to 2880). */
function window(rule: ScheduleRule): { start: number; end: number } {
  const start = rule.startTime ? toMinutes(rule.startTime) : 0;
  let end = rule.endTime ? toMinutes(rule.endTime) : 1440;
  if (end <= start) end += 1440; // crosses midnight (or 24 hours if equal)
  return { start, end };
}

/** The rule "starts" on the given day (day of the week and validity period). */
function startsOn(rule: ScheduleRule, day: number): boolean {
  if (!(rule.daysOfWeek & dayBit(isoWeekday(day)))) return false;
  if (rule.startDate && day < dayNumber(rule.startDate)) return false;
  if (rule.endDate && day > dayNumber(rule.endDate)) return false;
  return true;
}

/** The rule is active at the local instant (day, minutes). */
export function ruleMatches(rule: ScheduleRule, day: number, minutes: number): boolean {
  if (!rule.isEnabled) return false;
  const { start, end } = window(rule);
  // Occurrence that started today…
  if (startsOn(rule, day) && minutes >= start && minutes < end) return true;
  // …or started yesterday and spills past midnight (it belongs to the start day).
  if (end > 1440 && startsOn(rule, day - 1) && minutes + 1440 < end) return true;
  return false;
}

/** `YYYY-MM-DD` shifted by `n` days. */
export const addDays = (date: string, n: number) => dayString(dayNumber(date) + n);

/** Day of the week of a date: 1 = Monday … 7 = Sunday. */
export const weekdayOf = (date: string) => isoWeekday(dayNumber(date));

/**
 * Spans (in minutes 0–1440) in which the rule covers the given day, ignoring the
 * enabled/suspended state: the occurrence started that day and the tail of the one started the day before.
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

/** Precedence order: priority, then most recent update, then highest id. */
export function compareRules(a: ScheduleRule, b: ScheduleRule): number {
  return b.priority - a.priority || b.updatedAt - a.updatedAt || b.id - a.id;
}

/** Instant of a local time `minutes` (even beyond 1440) starting from day `day`. */
function instant(day: number, minutes: number, tz: string): number {
  const d = day + Math.floor(minutes / 1440);
  const m = minutes % 1440;
  return zonedDateTimeToEpoch(`${dayString(d)}T${pad(Math.floor(m / 60))}:${pad(m % 60)}`, tz);
}

/**
 * Channel on air at instant `now`.
 * A time that doesn't exist because of the DST switch is moved forward by one hour
 * (like `Temporal`, "compatible" disambiguation).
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

  // The result can only change at the start or end of a window, or at midnight
  // (change of day of the week or of validity period).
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

/** Sequence of what goes on air between `from` and `to` (consecutive segments merged). */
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
 * Rules that have at least one occurrence in the period but never go on air,
 * because they are always covered by rules with higher precedence.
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

/** State of the rule relative to today (local day `today`, `YYYY-MM-DD`). */
export function scheduleState(
  rule: Pick<ScheduleRule, 'startDate' | 'endDate'>,
  today: string,
): 'active' | 'future' | 'expired' {
  if (rule.endDate && rule.endDate < today) return 'expired';
  if (rule.startDate && rule.startDate > today) return 'future';
  return 'active';
}

/** Readable description of the days: "Every day", "Monday to Friday", "Mon, Wed". */
export function describeDays(mask: number, t: Translator): string {
  if ((mask & ALL_DAYS) === ALL_DAYS) return t('days.everyDay');
  if (mask === WEEKDAYS_MASK) return t('days.weekdays');
  if (mask === WEEKEND_MASK) return t('days.weekend');
  return DAY_KEYS.filter((_, i) => mask & (1 << i))
    .map((d) => t(`days.short.${d}`))
    .join(', ');
}

// ── API schemas ─────────────────────────────────────────────────────────────

const timeSchema = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'validation.invalidTime');
const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'validation.invalidDate');

export const scheduleInputSchema = z
  .object({
    channelId: z.number().int().positive('validation.chooseChannel'),
    name: z.string().trim().max(100).default(''),
    priority: z.number().int().min(-1000).max(1000).default(0),
    daysOfWeek: z.number().int().min(1, 'validation.chooseDay').max(ALL_DAYS).default(ALL_DAYS),
    startTime: timeSchema.nullable().default(null),
    endTime: timeSchema.nullable().default(null),
    startDate: dateSchema.nullable().default(null),
    endDate: dateSchema.nullable().default(null),
    isEnabled: z.boolean().default(true),
  })
  .refine((s) => !s.startDate || !s.endDate || s.startDate <= s.endDate, {
    message: 'validation.endDateAfterStart',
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
  .refine((q) => q.from <= q.to, { message: 'validation.invalidRange', path: ['to'] })
  .refine((q) => dayNumber(q.to) - dayNumber(q.from) <= 62, {
    message: 'validation.max62Days',
    path: ['to'],
  });

export interface UpcomingChangeDto {
  screen: { id: number; name: string };
  at: number;
  channel: { id: number; name: string } | null;
  scheduleName: string | null;
}
