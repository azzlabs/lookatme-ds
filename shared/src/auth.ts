import { z } from 'zod';
import { languageSchema, type Language } from './i18n/index.js';
import { isValidTimeZone } from './time.js';

/** Role labels: translation keys `roles.<role>`. */
export const ROLES = ['viewer', 'editor', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Each role includes the permissions of the previous ones. */
export function hasRole(userRole: Role, required: Role): boolean {
  return ROLES.indexOf(userRole) >= ROLES.indexOf(required);
}

export const PASSWORD_MIN_LENGTH = 10;

export const nameSchema = z.string().trim().min(1).max(100);

export const emailSchema = z.string().trim().toLowerCase().max(254).pipe(z.email());

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, 'validation.passwordMinLength')
  .max(200);

export const timezoneSchema = z.string().refine(isValidTimeZone, 'validation.invalidTimezone');

const passwordNotEmail = <T extends { email: string; password: string }>(v: T) =>
  v.password.trim().toLowerCase() !== v.email.trim().toLowerCase();
const passwordNotEmailIssue = {
  message: 'validation.passwordEqualsEmail',
  path: ['password'],
};

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, 'validation.enterEmail'),
  password: z.string().min(1, 'validation.enterPassword'),
  remember: z.boolean().default(false),
});
export type LoginInput = z.input<typeof loginSchema>;

export const setupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    timezone: timezoneSchema,
    language: languageSchema.default('en'),
  })
  .refine(passwordNotEmail, passwordNotEmailIssue);
export type SetupInput = z.input<typeof setupSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'validation.enterCurrentPassword'),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const updateMeSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  language: languageSchema.optional(),
});
export type UpdateMeInput = z.input<typeof updateMeSchema>;

export interface MeDto {
  id: number;
  email: string;
  name: string;
  role: Role;
  language: Language;
  mustChangePassword: boolean;
  lastLoginAt: number | null;
}

export interface SessionDto {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: number;
  lastUsedAt: number;
  expiresAt: number;
  current: boolean;
}

export interface SetupStatusDto {
  needsSetup: boolean;
}

/** Reason for the 403 when the user must change their password before continuing. */
export const MUST_CHANGE_PASSWORD = 'MUST_CHANGE_PASSWORD';
