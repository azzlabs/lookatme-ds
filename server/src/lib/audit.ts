import type { Db } from '../db/index.js';
import { auditLog } from '../db/schema.js';

export interface AuditEvent {
  userId: number | null;
  action: string;
  entity?: string;
  entityId?: number;
  details?: unknown;
}

export function audit(db: Db, event: AuditEvent): void {
  db.insert(auditLog)
    .values({
      userId: event.userId,
      action: event.action,
      entity: event.entity ?? null,
      entityId: event.entityId ?? null,
      details: event.details ?? null,
    })
    .run();
}
