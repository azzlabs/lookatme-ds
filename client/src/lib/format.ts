import { locale, t } from './i18n.js';

const dateTimeFormatters = new Map<string, Intl.DateTimeFormat>();

function formatter(tz: string, withTime: boolean): Intl.DateTimeFormat {
  const key = `${tz}|${withTime}`;
  let f = dateTimeFormatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat(locale(), {
      timeZone: tz,
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    });
    dateTimeFormatters.set(key, f);
  }
  return f;
}

/** `15/11/2026, 14:30` in the global time zone. */
export function formatDateTime(ms: number | null | undefined, tz: string): string {
  return ms == null ? '—' : formatter(tz, true).format(ms);
}

export function formatDate(ms: number | null | undefined, tz: string): string {
  return ms == null ? '—' : formatter(tz, false).format(ms);
}

const relative = new Intl.RelativeTimeFormat(locale(), { numeric: 'auto' });

/** `5 minutes ago`, `yesterday`… (relative time) */
export function formatRelative(ms: number | null | undefined, now = Date.now()): string {
  if (ms == null) return t('format.never');
  const diffSec = Math.round((ms - now) / 1000);
  const abs = Math.abs(diffSec);
  if (abs < 60) return t('format.now');
  if (abs < 3600) return relative.format(Math.round(diffSec / 60), 'minute');
  if (abs < 86400) return relative.format(Math.round(diffSec / 3600), 'hour');
  if (abs < 30 * 86400) return relative.format(Math.round(diffSec / 86400), 'day');
  return relative.format(Math.round(diffSec / (30 * 86400)), 'month');
}

const numbers = new Intl.NumberFormat(locale());
export const formatNumber = (n: number) => numbers.format(n);

/** Initials for the avatar: "Mario Rossi" → "MR". */
export function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? [parts[0]![0], parts.at(-1)![0]] : [parts[0]?.[0]];
  return letters.join('').toUpperCase() || '?';
}

/** Short description of a user agent: "Chrome on macOS". */
export function describeUserAgent(ua: string | null): string {
  if (!ua) return t('format.unknownDevice');
  const browser = /Edg\//.test(ua)
    ? 'Edge'
    : /Firefox\//.test(ua)
      ? 'Firefox'
      : /Chrome\//.test(ua)
        ? 'Chrome'
        : /Safari\//.test(ua)
          ? 'Safari'
          : 'Browser';
  const os = /Windows/.test(ua)
    ? 'Windows'
    : /iPhone|iPad/.test(ua)
      ? 'iOS'
      : /Mac OS X/.test(ua)
        ? 'macOS'
        : /Android/.test(ua)
          ? 'Android'
          : /Linux/.test(ua)
            ? 'Linux'
            : t('format.unknownSystem');
  return t('format.browserOnOs', { browser, os });
}
