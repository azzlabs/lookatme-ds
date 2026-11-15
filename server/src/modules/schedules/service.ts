import {
  zonedParts,
  type ScheduleDto,
  type ScheduleInput,
  type ScheduleRule,
} from '@lookatme/shared';
import { and, eq, gte, isNull, or } from 'drizzle-orm';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { channels, schedules, screens } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';

export type ScheduleRow = typeof schedules.$inferSelect;

export const toRule = (r: ScheduleRow): ScheduleRule => ({
  id: r.id,
  channelId: r.channelId,
  priority: r.priority,
  daysOfWeek: r.daysOfWeek,
  startTime: r.startTime,
  endTime: r.endTime,
  startDate: r.startDate,
  endDate: r.endDate,
  isEnabled: r.isEnabled,
  updatedAt: r.updatedAt,
});

export function toScheduleDto(
  r: ScheduleRow,
  screen: { id: number; name: string },
  channel: { id: number; name: string },
): ScheduleDto {
  return { ...toRule(r), name: r.name, screen, channel, createdAt: r.createdAt };
}

export const scheduleSearchText = (name: string, channelName: string) =>
  normalizeSearchText(`${name} ${channelName}`);

/** Data di oggi (`YYYY-MM-DD`) nel fuso globale. */
export const todayIn = (tz: string, now = Date.now()) => zonedParts(now, tz).date;

/**
 * Regole attive di uno schermo che possono ancora andare in onda:
 * le scadute vengono escluse (con un giorno di margine per le fasce oltre la mezzanotte).
 */
export function rulesForScreen(db: Db, screenId: number, tz: string): ScheduleRule[] {
  const yesterday = zonedParts(Date.now() - 86_400_000, tz).date;
  return db
    .select()
    .from(schedules)
    .where(
      and(
        eq(schedules.screenId, screenId),
        eq(schedules.isEnabled, true),
        or(isNull(schedules.endDate), gte(schedules.endDate, yesterday)),
      ),
    )
    .all()
    .map(toRule);
}

export function getSchedule(db: Db, id: number): ScheduleRow {
  const row = db.select().from(schedules).where(eq(schedules.id, id)).get();
  if (!row) throw new AppError('NOT_FOUND', 'Programmazione non trovata');
  return row;
}

export function scheduleDetail(db: Db, id: number): ScheduleDto {
  const row = db
    .select({ s: schedules, screenName: screens.name, channelName: channels.name })
    .from(schedules)
    .innerJoin(screens, eq(screens.id, schedules.screenId))
    .innerJoin(channels, eq(channels.id, schedules.channelId))
    .where(eq(schedules.id, id))
    .get();
  if (!row) throw new AppError('NOT_FOUND', 'Programmazione non trovata');
  return toScheduleDto(
    row.s,
    { id: row.s.screenId, name: row.screenName },
    { id: row.s.channelId, name: row.channelName },
  );
}

/** Nome del canale, verificando che esista. */
export function channelName(db: Db, channelId: number): string {
  const c = db
    .select({ name: channels.name })
    .from(channels)
    .where(eq(channels.id, channelId))
    .get();
  if (!c) {
    throw new AppError('VALIDATION_ERROR', 'Il canale scelto non esiste più', {
      channelId: ['Canale non trovato'],
    });
  }
  return c.name;
}

export function scheduleValues(input: ReturnType<typeof normalizeInput>, cName: string) {
  return { ...input, searchText: scheduleSearchText(input.name, cName) };
}

export function normalizeInput(input: ScheduleInput) {
  return {
    channelId: input.channelId,
    name: input.name ?? '',
    priority: input.priority ?? 0,
    daysOfWeek: input.daysOfWeek ?? 127,
    startTime: input.startTime ?? null,
    endTime: input.endTime ?? null,
    startDate: input.startDate ?? null,
    endDate: input.endDate ?? null,
    isEnabled: input.isEnabled ?? true,
  };
}
