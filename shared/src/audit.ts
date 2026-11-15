import { z } from 'zod';
import { csvParam, dateParam, listQuerySchema } from './api.js';

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  setup: 'Configurazione iniziale',
  login: 'Accesso',
  login_failed: 'Accesso fallito',
  logout: 'Uscita',
  password_change: 'Cambio password',
  password_reset: 'Reimpostazione password',
  create: 'Creazione',
  update: 'Modifica',
  delete: 'Eliminazione',
  bulk: 'Azione multipla',
  import: 'Importazione',
};

export const AUDIT_ENTITY_LABELS: Record<string, string> = {
  user: 'Utente',
  settings: 'Impostazioni',
  session: 'Sessione',
};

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
