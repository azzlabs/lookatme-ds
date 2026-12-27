import { z } from 'zod';
import { boolParam, bulkSelectionSchema, csvParam, listQuerySchema } from './api.js';
import { emailSchema, nameSchema, passwordSchema, ROLES, type Role } from './auth.js';
import type { Language } from './i18n/index.js';

export interface UserDto {
  id: number;
  email: string;
  name: string;
  role: Role;
  language: Language;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: number | null;
  createdAt: number;
  updatedAt: number;
}

export const USER_SORT_FIELDS = ['name', 'email', 'role', 'lastLoginAt'] as const;

export const usersListQuerySchema = listQuerySchema(USER_SORT_FIELDS).extend({
  role: csvParam(z.enum(ROLES)).optional(),
  active: boolParam.optional(),
});
export type UsersListQuery = z.output<typeof usersListQuerySchema>;

export const createUserSchema = z.object({
  name: nameSchema,
  email: emailSchema,
  role: z.enum(ROLES),
  /** If missing the server generates a temporary password and returns it only once. */
  password: passwordSchema.optional(),
  mustChangePassword: z.boolean().default(true),
});
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: nameSchema,
    email: emailSchema,
    role: z.enum(ROLES),
    isActive: z.boolean(),
  })
  .partial();
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export interface CreateUserResponse {
  user: UserDto;
  temporaryPassword?: string;
}

export interface ResetPasswordResponse {
  temporaryPassword: string;
}

export const usersBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('activate') }),
    z.object({ type: z.literal('deactivate') }),
  ]),
});
export type UsersBulkInput = z.input<typeof usersBulkSchema>;
