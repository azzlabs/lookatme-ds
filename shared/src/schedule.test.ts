import { describe, expect, it } from 'vitest';
import {
  computeTimeline,
  describeDays,
  resolveChannel,
  scheduleInputSchema,
  scheduleState,
  shadowedRules,
  WEEKDAYS_MASK,
  type ScheduleRule,
} from './schedule.js';
import { zonedDateTimeToEpoch } from './time.js';
import { createTranslator } from './i18n/index.js';

const TZ = 'Europe/Rome';
const at = (local: string) => zonedDateTimeToEpoch(local, TZ);
const iso = (ms: number) => new Date(ms).toISOString();

let nextId = 1;
const rule = (p: Partial<ScheduleRule>): ScheduleRule => ({
  id: nextId++,
  channelId: 10,
  priority: 0,
  daysOfWeek: 127,
  startTime: null,
  endTime: null,
  startDate: null,
  endDate: null,
  isEnabled: true,
  updatedAt: 0,
  ...p,
});

// 16/11/2026 is a Monday.
describe('resolveChannel', () => {
  it('no rules: default channel, recheck at midnight', () => {
    const r = resolveChannel(at('2026-11-16T10:00'), TZ, [], 1);
    expect(r).toEqual({ channelId: 1, scheduleId: null, until: at('2026-11-17T00:00') });
    expect(resolveChannel(at('2026-11-16T10:00'), TZ, [], null).channelId).toBeNull();
  });

  it('time window on weekdays: start included, end excluded', () => {
    const colazione = rule({
      channelId: 2,
      daysOfWeek: WEEKDAYS_MASK,
      startTime: '07:00',
      endTime: '11:00',
    });
    const rules = [colazione];
    expect(resolveChannel(at('2026-11-16T06:59'), TZ, rules, 1)).toMatchObject({
      channelId: 1,
      until: at('2026-11-16T07:00'),
    });
    expect(resolveChannel(at('2026-11-16T07:00'), TZ, rules, 1)).toMatchObject({
      channelId: 2,
      scheduleId: colazione.id,
      until: at('2026-11-16T11:00'),
    });
    expect(resolveChannel(at('2026-11-16T11:00'), TZ, rules, 1).channelId).toBe(1);
    // Saturday 21/11 does not match.
    expect(resolveChannel(at('2026-11-21T08:00'), TZ, rules, 1).channelId).toBe(1);
  });

  it('the part after midnight belongs to the start day', () => {
    // Fridays only, 22:00–06:00.
    const night = rule({ channelId: 3, daysOfWeek: 1 << 4, startTime: '22:00', endTime: '06:00' });
    const rules = [night];
    expect(resolveChannel(at('2026-11-20T23:00'), TZ, rules, 1).channelId).toBe(3); // Friday evening
    const saturdayNight = resolveChannel(at('2026-11-21T02:00'), TZ, rules, 1); // early Saturday morning
    expect(saturdayNight).toMatchObject({ channelId: 3, until: at('2026-11-21T06:00') });
    expect(resolveChannel(at('2026-11-22T02:00'), TZ, rules, 1).channelId).toBe(1); // Sunday: Saturday is not among the days
  });

  it('the validity period is checked on the start day (bounds included)', () => {
    const promo = rule({
      channelId: 4,
      startDate: '2026-11-27',
      endDate: '2026-11-29',
      startTime: '20:00',
      endTime: '02:00',
    });
    expect(resolveChannel(at('2026-11-26T21:00'), TZ, [promo], 1).channelId).toBe(1);
    expect(resolveChannel(at('2026-11-29T21:00'), TZ, [promo], 1).channelId).toBe(4);
    // The night of the 29th spills into the 30th: it still applies because it started on the 29th.
    expect(resolveChannel(at('2026-11-30T01:00'), TZ, [promo], 1).channelId).toBe(4);
    expect(resolveChannel(at('2026-11-30T21:00'), TZ, [promo], 1).channelId).toBe(1);
  });

  it('precedence: priority, then most recent change, then id', () => {
    const base = rule({ channelId: 5, priority: 10 });
    const alta = rule({ channelId: 6, priority: 50, startTime: '09:00', endTime: '12:00' });
    expect(resolveChannel(at('2026-11-16T10:00'), TZ, [base, alta], 1).channelId).toBe(6);
    expect(resolveChannel(at('2026-11-16T13:00'), TZ, [base, alta], 1).channelId).toBe(5);

    const a = rule({ channelId: 7, priority: 1, updatedAt: 100 });
    const b = rule({ channelId: 8, priority: 1, updatedAt: 200 });
    expect(resolveChannel(at('2026-11-16T10:00'), TZ, [a, b], 1).channelId).toBe(8);
    const c = rule({ channelId: 9, priority: 1, updatedAt: 200 });
    expect(resolveChannel(at('2026-11-16T10:00'), TZ, [a, b, c], 1).channelId).toBe(9);
  });

  it('ignores disabled rules', () => {
    expect(
      resolveChannel(at('2026-11-16T10:00'), TZ, [rule({ channelId: 2, isEnabled: false })], 1)
        .channelId,
    ).toBe(1);
  });

  it("switch to summer time: the time that doesn't exist moves forward by one hour", () => {
    // 29/03/2026: at 02:00 clocks go forward to 03:00.
    const r = rule({ channelId: 2, startTime: '02:30', endTime: '05:00' });
    const before = resolveChannel(at('2026-03-29T01:00'), TZ, [r], 1);
    expect(before.channelId).toBe(1);
    expect(iso(before.until)).toBe('2026-03-29T01:30:00.000Z'); // 03:30 summer time
    expect(resolveChannel(Date.parse('2026-03-29T01:45:00Z'), TZ, [r], 1).channelId).toBe(2);
  });

  it('switch to winter time: the window lasts one hour longer', () => {
    // 25/10/2026: at 03:00 clocks go back to 02:00.
    const r = rule({ channelId: 2, startTime: '01:00', endTime: '04:00' });
    const segs = computeTimeline(at('2026-10-25T00:00'), at('2026-10-25T06:00'), TZ, [r], 1);
    const lungo = segs.find((s) => s.channelId === 2)!;
    expect((lungo.to - lungo.from) / 3_600_000).toBe(4);
  });
});

describe('timeline and covered rules', () => {
  it('one week: merged segments without gaps', () => {
    const r = rule({
      channelId: 2,
      daysOfWeek: WEEKDAYS_MASK,
      startTime: '07:00',
      endTime: '11:00',
    });
    const from = at('2026-11-16T00:00');
    const to = at('2026-11-23T00:00');
    const segs = computeTimeline(from, to, TZ, [r], 1);
    expect(segs[0]!.from).toBe(from);
    expect(segs.at(-1)!.to).toBe(to);
    for (let i = 1; i < segs.length; i++) expect(segs[i]!.from).toBe(segs[i - 1]!.to);
    expect(segs.filter((s) => s.channelId === 2)).toHaveLength(5);
  });

  it('reports the rules that never go on air', () => {
    const always = rule({ channelId: 2, priority: 10 });
    const coperta = rule({ channelId: 3, priority: 1, startTime: '08:00', endTime: '09:00' });
    const futura = rule({ channelId: 4, startDate: '2027-06-01' });
    const ids = shadowedRules(at('2026-11-16T00:00'), at('2026-11-30T00:00'), TZ, [
      always,
      coperta,
      futura,
    ]);
    expect(ids).toEqual([coperta.id]);
  });
});

describe('calendar', () => {
  it('spans of a rule in a day, including the tails of the previous night', async () => {
    const { ruleSegmentsOnDay, addDays, weekdayOf } = await import('./schedule.js');
    const night = rule({ daysOfWeek: 1 << 4, startTime: '22:00', endTime: '06:00' }); // Friday
    expect(ruleSegmentsOnDay(night, '2026-11-20')).toEqual([{ start: 1320, end: 1440 }]);
    expect(ruleSegmentsOnDay(night, '2026-11-21')).toEqual([{ start: 0, end: 360 }]);
    expect(ruleSegmentsOnDay(night, '2026-11-22')).toEqual([]);
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(weekdayOf('2026-11-16')).toBe(1);
  });
});

describe('utilities', () => {
  it('state relative to today', () => {
    expect(scheduleState({ startDate: null, endDate: '2026-11-15' }, '2026-11-16')).toBe('expired');
    expect(scheduleState({ startDate: '2026-12-01', endDate: null }, '2026-11-16')).toBe('future');
    expect(scheduleState({ startDate: '2026-11-16', endDate: '2026-11-16' }, '2026-11-16')).toBe(
      'active',
    );
  });

  it('describes the days', () => {
    const tIt = createTranslator('it');
    const tEn = createTranslator('en');
    expect(describeDays(127, tIt)).toBe('Tutti i giorni');
    expect(describeDays(WEEKDAYS_MASK, tIt)).toBe('Dal lunedì al venerdì');
    expect(describeDays(1 | 4 | 64, tIt)).toBe('lun, mer, dom');
    expect(describeDays(1 | 4 | 64, tEn)).toBe('Mon, Wed, Sun');
  });

  it('validates the rules', () => {
    expect(scheduleInputSchema.safeParse({ channelId: 1, startTime: '25:00' }).success).toBe(false);
    expect(scheduleInputSchema.safeParse({ channelId: 1, daysOfWeek: 0 }).success).toBe(false);
    expect(
      scheduleInputSchema.safeParse({
        channelId: 1,
        startDate: '2026-12-02',
        endDate: '2026-12-01',
      }).success,
    ).toBe(false);
    expect(scheduleInputSchema.parse({ channelId: 1 })).toMatchObject({
      daysOfWeek: 127,
      priority: 0,
      isEnabled: true,
    });
  });
});
