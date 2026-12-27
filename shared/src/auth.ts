import { z } from 'zod';
import { isValidTimeZone } from './time.js';

export const ROLES = ['viewer', 'editor', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const ROLE_LABELS: Record<Role, string> = {
  viewer: 'Visualizzatore',
  editor: 'Editor',
  admin: 'Amministratore',
};

/** Each role includes the permissions of the previous ones. */
export function hasRole(userRole: Role, required: Role): boolean {
  return ROLES.indexOf(userRole) >= ROLES.indexOf(required);
}

export const PASSWORD_MIN_LENGTH = 10;

export const nameSchema = z
  .string()
  .trim()
  .min(1, 'Il nome è obbligatorio')
  .max(100, 'Massimo 100 caratteri');

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, 'Email troppo lunga')
  .pipe(z.email('Email non valida'));

export const passwordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `La password deve avere almeno ${PASSWORD_MIN_LENGTH} caratteri`)
  .max(200, 'Password troppo lunga');

export const timezoneSchema = z.string().refine(isValidTimeZone, 'Fuso orario non valido');

const passwordNotEmail = <T extends { email: string; password: string }>(v: T) =>
  v.password.trim().toLowerCase() !== v.email.trim().toLowerCase();
const passwordNotEmailIssue = {
  message: "La password non può essere uguale all'email",
  path: ['password'],
};

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().min(1, "Inserisci l'email"),
  password: z.string().min(1, 'Inserisci la password'),
  remember: z.boolean().default(false),
});
export type LoginInput = z.input<typeof loginSchema>;

export const setupSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    password: passwordSchema,
    timezone: timezoneSchema,
  })
  .refine(passwordNotEmail, passwordNotEmailIssue);
export type SetupInput = z.input<typeof setupSchema>;

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1, 'Inserisci la password attuale'),
  newPassword: passwordSchema,
});
export type ChangePasswordInput = z.input<typeof changePasswordSchema>;

export const updateMeSchema = z.object({ name: nameSchema, email: emailSchema });
export type UpdateMeInput = z.input<typeof updateMeSchema>;

export interface MeDto {
  id: number;
  email: string;
  name: string;
  role: Role;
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
