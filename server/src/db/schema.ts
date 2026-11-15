import { sqliteTable, text } from 'drizzle-orm/sqlite-core';

/**
 * Schema del database (vedi specs/02-modello-dati.md).
 * Le tabelle vengono aggiunte milestone dopo milestone, ognuna con la sua migrazione.
 */

export const settings = sqliteTable('settings', {
  key: text('key').primaryKey(),
  /** Valore JSON. */
  value: text('value', { mode: 'json' }).notNull(),
});
