import { describe, expect, it } from 'vitest';
import { isValidTimeZone, timeZoneOffsetMs, zonedDayStart } from './time.js';

const HOUR = 3600_000;

describe('time', () => {
  it('riconosce i fusi validi', () => {
    expect(isValidTimeZone('Europe/Rome')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });

  it("calcola lo scarto con l'ora solare e legale", () => {
    expect(timeZoneOffsetMs(Date.UTC(2026, 0, 15, 12), 'Europe/Rome')).toBe(HOUR);
    expect(timeZoneOffsetMs(Date.UTC(2026, 6, 15, 12), 'Europe/Rome')).toBe(2 * HOUR);
  });

  it("calcola l'inizio del giorno nel fuso", () => {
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

  it("gestisce i giorni di cambio dell'ora", () => {
    // 29/03/2026: in Italia si passa all'ora legale alle 02:00
    expect(new Date(zonedDayStart('2026-03-29', 'Europe/Rome')).toISOString()).toBe(
      '2026-03-28T23:00:00.000Z',
    );
    expect(new Date(zonedDayStart('2026-03-29', 'Europe/Rome', true)).toISOString()).toBe(
      '2026-03-29T22:00:00.000Z',
    );
  });
});
