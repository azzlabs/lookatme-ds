import type { Db } from './index.js';
import { settings } from './schema.js';

/** Initial settings; does not overwrite values already present. */
export const DEFAULT_SETTINGS: Record<string, unknown> = {
  site_name: 'LookAtMe-DS',
  timezone: 'Europe/Rome',
  screen_language: 'en',
};

export function seed(db: Db): number {
  let inserted = 0;
  for (const [key, value] of Object.entries(DEFAULT_SETTINGS)) {
    const result = db.insert(settings).values({ key, value }).onConflictDoNothing().run();
    inserted += result.changes;
  }
  return inserted;
}
