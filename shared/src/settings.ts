import { z } from 'zod';
import { timezoneSchema } from './auth.js';

export const settingsSchema = z.object({
  siteName: z.string().trim().min(1, 'Il nome è obbligatorio').max(60, 'Massimo 60 caratteri'),
  timezone: timezoneSchema,
});
export type SettingsDto = z.output<typeof settingsSchema>;
export type SettingsInput = z.input<typeof settingsSchema>;
