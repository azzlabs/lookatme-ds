import { TAG_PALETTE, type ScheduleDto } from '@lookatme/shared';
import { t } from '../../../lib/i18n.js';

/** Stable color per channel (same palette as tags). */
export const channelColor = (channelId: number | null) =>
  channelId === null ? '#b7b9cc' : TAG_PALETTE[channelId % TAG_PALETTE.length]!;

export const minutesLabel = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Readable time window: "All day", "07:00–11:00", "22:00–06:00 (until the next day)". */
export function describeHours(s: Pick<ScheduleDto, 'startTime' | 'endTime'>): string {
  if (!s.startTime && !s.endTime) return t('schedules.allDay');
  const from = s.startTime ?? '00:00';
  const to = s.endTime ?? '24:00';
  const crosses = s.endTime !== null && s.endTime <= from;
  return `${from}–${to}${crosses ? ` ${t('schedules.untilNextDay')}` : ''}`;
}

/** Readable period: "Always", "from 28/11/2026", "28/11/2026 – 01/12/2026". */
export function describePeriod(s: Pick<ScheduleDto, 'startDate' | 'endDate'>): string {
  const dmy = (d: string) => d.split('-').reverse().join('/');
  if (!s.startDate && !s.endDate) return t('schedules.always');
  if (s.startDate && s.endDate)
    return s.startDate === s.endDate
      ? t('schedules.onDate', { date: dmy(s.startDate) })
      : `${dmy(s.startDate)} – ${dmy(s.endDate)}`;
  return s.startDate
    ? t('schedules.fromDate', { date: dmy(s.startDate) })
    : t('schedules.untilDate', { date: dmy(s.endDate!) });
}
