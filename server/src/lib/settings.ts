import { DEFAULT_LANGUAGE, parseLanguage, type SettingsDto } from '@lookatme/shared';
import { eq } from 'drizzle-orm';
import type { Db } from '../db/index.js';
import { settings } from '../db/schema.js';
import { DEFAULT_SETTINGS } from '../db/seed.js';

const KEYS: Record<keyof SettingsDto, string> = {
  siteName: 'site_name',
  timezone: 'timezone',
  screenLanguage: 'screen_language',
};

export function getSettings(db: Pick<Db, 'select'>): SettingsDto {
  const rows = db.select().from(settings).all();
  const map = new Map(rows.map((r) => [r.key, r.value]));
  const read = (key: string) => (map.get(key) ?? DEFAULT_SETTINGS[key]) as string;
  return {
    siteName: read(KEYS.siteName),
    timezone: read(KEYS.timezone),
    screenLanguage: parseLanguage(read(KEYS.screenLanguage)) ?? DEFAULT_LANGUAGE,
  };
}

export function updateSettings(db: Db, values: Partial<SettingsDto>): void {
  db.transaction((tx) => {
    for (const [field, value] of Object.entries(values)) {
      const key = KEYS[field as keyof SettingsDto];
      if (!key || value === undefined) continue;
      tx.insert(settings)
        .values({ key, value })
        .onConflictDoUpdate({ target: settings.key, set: { value } })
        .run();
    }
  });
}

export function getTimezone(db: Db): string {
  const row = db.select().from(settings).where(eq(settings.key, KEYS.timezone)).get();
  return (row?.value as string | undefined) ?? (DEFAULT_SETTINGS.timezone as string);
}
