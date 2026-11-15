import type { Role } from '@lookatme/shared';
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Schema del database (vedi specs/02-modello-dati.md).
 * Le tabelle vengono aggiunte milestone dopo milestone, ognuna con la sua migrazione.
 * Date: epoch ms UTC.
 */

const now = () => Date.now();

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  /** Valore JSON. */
  value: text('value', { mode: 'json' }).notNull(),
});

export const users = sqliteTable(
  'users',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    email: text('email').notNull().unique(),
    name: text('name').notNull(),
    passwordHash: text('password_hash').notNull(),
    role: text('role').$type<Role>().notNull(),
    isActive: integer('is_active', { mode: 'boolean' }).notNull().default(true),
    mustChangePassword: integer('must_change_password', { mode: 'boolean' })
      .notNull()
      .default(false),
    lastLoginAt: integer('last_login_at'),
    searchText: text('search_text').notNull().default(''),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    updatedAt: integer('updated_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('users_name_idx').on(t.name),
    index('users_role_idx').on(t.role),
    index('users_last_login_idx').on(t.lastLoginAt),
  ],
);

export const sessions = sqliteTable(
  'sessions',
  {
    /** sha256 del token del cookie: il token in chiaro non viene salvato. */
    id: text('id').primaryKey(),
    userId: integer('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    remember: integer('remember', { mode: 'boolean' }).notNull().default(false),
    expiresAt: integer('expires_at').notNull(),
    ip: text('ip'),
    userAgent: text('user_agent'),
    createdAt: integer('created_at').notNull().$defaultFn(now),
    lastUsedAt: integer('last_used_at').notNull().$defaultFn(now),
  },
  (t) => [index('sessions_user_idx').on(t.userId), index('sessions_expires_idx').on(t.expiresAt)],
);

export const auditLog = sqliteTable(
  'audit_log',
  {
    id: integer('id').primaryKey({ autoIncrement: true }),
    userId: integer('user_id').references(() => users.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    entity: text('entity'),
    entityId: integer('entity_id'),
    details: text('details', { mode: 'json' }),
    createdAt: integer('created_at').notNull().$defaultFn(now),
  },
  (t) => [
    index('audit_created_idx').on(t.createdAt),
    index('audit_user_idx').on(t.userId),
    index('audit_action_idx').on(t.action),
  ],
);
