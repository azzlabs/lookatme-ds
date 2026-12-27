import { z } from 'zod';
import { csvParam, dateParam, listQuerySchema } from './api.js';

/** Labels: translation keys `audit.actions.<action>` and `audit.entities.<entity>`. */
export const AUDIT_ACTIONS = [
  'setup',
  'login',
  'login_failed',
  'logout',
  'password_change',
  'password_reset',
  'create',
  'update',
  'delete',
  'bulk',
  'import',
] as const;

export const auditListQuerySchema = listQuerySchema(['createdAt'], {
  defaultOrder: 'desc',
}).extend({
  userId: z.coerce.number().int().positive().optional(),
  action: csvParam(z.string().min(1).max(40)).optional(),
  entity: z.string().max(40).optional(),
  from: dateParam.optional(),
  to: dateParam.optional(),
});
export type AuditListQuery = z.output<typeof auditListQuerySchema>;

export interface AuditEntryDto {
  id: number;
  createdAt: number;
  userId: number | null;
  userName: string | null;
  action: string;
  entity: string | null;
  entityId: number | null;
  details: unknown;
}
