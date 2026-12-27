import { describe, expect, it } from 'vitest';
import {
  epochToZonedInput,
  isValidTimeZone,
  timeZoneOffsetMs,
  zonedDateTimeToEpoch,
  zonedDayStart,
} from './time.js';

const HOUR = 3600_000;

describe('time', () => {
  it('recognizes valid time zones', () => {
    expect(isValidTimeZone('Europe/Rome')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });

  it('computes the offset in winter and summer time', () => {
    expect(timeZoneOffsetMs(Date.UTC(2026, 0, 15, 12), 'Europe/Rome')).toBe(HOUR);
    expect(timeZoneOffsetMs(Date.UTC(2026, 6, 15, 12), 'Europe/Rome')).toBe(2 * HOUR);
  });

  it('computes the start of the day in the time zone', () => {
    expect(new Date(zonedDayStart('2026-11-15', 'Europe/Rome')).toISOString()).toBe(
      '2026-11-14T23:00:00.000Z',
    );
    expect(new Date(zonedDayStart('2026-07-01', 'Europe/Rome')).toISOString()).toBe(
      '2026-06-30T22:00:00.000Z',
    );
    expect(new Date(zonedDayStart('2026-11-15', 'Europe/Rome', true)).toISOString()).toBe(
      '2026-11-15T23:00:00.000Z',
    );
  });

  it('converts local date and time in the time zone and back', () => {
    const ms = zonedDateTimeToEpoch('2026-11-15T14:30', 'Europe/Rome');
    expect(new Date(ms).toISOString()).toBe('2026-11-15T13:30:00.000Z');
    expect(epochToZonedInput(ms, 'Europe/Rome')).toBe('2026-11-15T14:30');
    expect(epochToZonedInput(Date.UTC(2026, 6, 1, 10), 'Europe/Rome')).toBe('2026-07-01T12:00');
  });

  it('handles DST switch days', () => {
    // 29/03/2026: in Italy clocks go forward at 02:00
    expect(new Date(zonedDayStart('2026-03-29', 'Europe/Rome')).toISOString()).toBe(
      '2026-03-28T23:00:00.000Z',
    );
    expect(new Date(zonedDayStart('2026-03-29', 'Europe/Rome', true)).toISOString()).toBe(
      '2026-03-29T22:00:00.000Z',
    );
  });
});
