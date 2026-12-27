import { z } from 'zod';
import { timezoneSchema } from './auth.js';
import { languageSchema } from './i18n/index.js';

export const settingsSchema = z.object({
  siteName: z.string().trim().min(1).max(60),
  timezone: timezoneSchema,
  /** Language of the players and of the counters' operator pages (they have no user). */
  screenLanguage: languageSchema.optional(),
});
export type SettingsDto = Required<z.output<typeof settingsSchema>>;
export type SettingsInput = z.input<typeof settingsSchema>;
