/** Fusi orari: tutto il sistema usa un unico fuso globale (settings.timezone). */

export function isValidTimeZone(tz: string): boolean {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatterFor(tz: string): Intl.DateTimeFormat {
  let f = formatters.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-US', {
      timeZone: tz,
      hourCycle: 'h23',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
    formatters.set(tz, f);
  }
  return f;
}

/** Scarto in millisecondi del fuso `tz` rispetto a UTC nell'istante `epochMs`. */
export function timeZoneOffsetMs(epochMs: number, tz: string): number {
  const parts = Object.fromEntries(
    formatterFor(tz)
      .formatToParts(new Date(epochMs))
      .map((p) => [p.type, p.value]),
  );
  const asUtc = Date.UTC(
    Number(parts.year),
    Number(parts.month) - 1,
    Number(parts.day),
    Number(parts.hour),
    Number(parts.minute),
    Number(parts.second),
  );
  return asUtc - Math.floor(epochMs / 1000) * 1000;
}

/**
 * Istante (epoch ms) di inizio del giorno `YYYY-MM-DD` nel fuso `tz`.
 * Con `endOfDay` restituisce l'inizio del giorno successivo (estremo escluso).
 */
export function zonedDayStart(date: string, tz: string, endOfDay = false): number {
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const wallClock = Date.UTC(y, m - 1, d + (endOfDay ? 1 : 0));
  let result = wallClock - timeZoneOffsetMs(wallClock, tz);
  // Secondo passaggio per i giorni di cambio dell'ora legale.
  const corrected = wallClock - timeZoneOffsetMs(result, tz);
  if (corrected !== result) result = corrected;
  return result;
}

/** Istante (epoch ms) di una data e ora locali `YYYY-MM-DDTHH:mm` nel fuso `tz`. */
export function zonedDateTimeToEpoch(local: string, tz: string): number {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local);
  if (!m) throw new Error(`Data e ora non valide: ${local}`);
  const [, y, mo, d, h, mi] = m.map(Number) as [number, number, number, number, number, number];
  const wallClock = Date.UTC(y, mo - 1, d, h, mi);
  let result = wallClock - timeZoneOffsetMs(wallClock, tz);
  const corrected = wallClock - timeZoneOffsetMs(result, tz);
  if (corrected !== result) result = corrected;
  return result;
}

/** `YYYY-MM-DDTHH:mm` di un istante nel fuso `tz` (per i campi datetime-local). */
export function epochToZonedInput(ms: number, tz: string): string {
  const local = new Date(ms + timeZoneOffsetMs(ms, tz));
  return local.toISOString().slice(0, 16);
}

export function listTimeZones(): string[] {
  return Intl.supportedValuesOf('timeZone');
}
