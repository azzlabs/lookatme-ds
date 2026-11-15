import { TAG_PALETTE, type ScheduleDto } from '@lookatme/shared';

/** Colore stabile per canale (stessa palette dei tag). */
export const channelColor = (channelId: number | null) =>
  channelId === null ? '#b7b9cc' : TAG_PALETTE[channelId % TAG_PALETTE.length]!;

export const minutesLabel = (m: number) =>
  `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

/** Fascia oraria leggibile: "Tutto il giorno", "07:00–11:00", "22:00–06:00 (notte)". */
export function describeHours(s: Pick<ScheduleDto, 'startTime' | 'endTime'>): string {
  if (!s.startTime && !s.endTime) return 'Tutto il giorno';
  const from = s.startTime ?? '00:00';
  const to = s.endTime ?? '24:00';
  const crosses = s.endTime !== null && s.endTime <= from;
  return `${from}–${to}${crosses ? ' (fino al giorno dopo)' : ''}`;
}

/** Periodo leggibile: "Sempre", "dal 28/11/2026", "28/11/2026 – 01/12/2026". */
export function describePeriod(s: Pick<ScheduleDto, 'startDate' | 'endDate'>): string {
  const it = (d: string) => d.split('-').reverse().join('/');
  if (!s.startDate && !s.endDate) return 'Sempre';
  if (s.startDate && s.endDate)
    return s.startDate === s.endDate
      ? `il ${it(s.startDate)}`
      : `${it(s.startDate)} – ${it(s.endDate)}`;
  return s.startDate ? `dal ${it(s.startDate)}` : `fino al ${it(s.endDate!)}`;
}
