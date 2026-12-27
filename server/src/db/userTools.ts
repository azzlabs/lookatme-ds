import { passwordSchema } from '@lookatme/shared';
import { asc, eq } from 'drizzle-orm';
import { audit } from '../lib/audit.js';
import { generateTemporaryPassword, hashPassword } from '../lib/password.js';
import type { Db } from './index.js';
import { sessions, users } from './schema.js';

/** Maintenance operations on users for the CLI (no HTTP session involved). */

export interface UserRow {
  id: number;
  email: string;
  name: string;
  role: string;
  isActive: boolean;
  mustChangePassword: boolean;
  lastLoginAt: number | null;
}

export function listUsers(db: Db): UserRow[] {
  return db
    .select({
      id: users.id,
      email: users.email,
      name: users.name,
      role: users.role,
      isActive: users.isActive,
      mustChangePassword: users.mustChangePassword,
      lastLoginAt: users.lastLoginAt,
    })
    .from(users)
    .orderBy(asc(users.id))
    .all();
}

export interface ResetResult {
  user: UserRow;
  /** Set only when the password was generated (not passed in). */
  temporaryPassword?: string;
}

/**
 * Resets the password of the user identified by email or numeric id.
 * Forces a change at next login and closes all of the user's sessions.
 */
export async function resetUserPassword(
  db: Db,
  ref: string,
  password?: string,
): Promise<ResetResult> {
  const user = findUser(db, ref);
  if (!user) throw new Error(`User not found: ${ref}`);

  if (password !== undefined) {
    const parsed = passwordSchema.safeParse(password);
    if (!parsed.success) throw new Error('Password too short or too long');
  }
  const temporaryPassword = password === undefined ? generateTemporaryPassword() : undefined;
  const passwordHash = await hashPassword(password ?? temporaryPassword!);

  db.transaction((tx) => {
    tx.update(users)
      .set({ passwordHash, mustChangePassword: true, updatedAt: Date.now() })
      .where(eq(users.id, user.id))
      .run();
    tx.delete(sessions).where(eq(sessions.userId, user.id)).run();
  });
  audit(db, {
    userId: null,
    action: 'password_reset',
    entity: 'user',
    entityId: user.id,
    details: { via: 'cli' },
  });

  return {
    user: { ...user, mustChangePassword: true },
    ...(temporaryPassword ? { temporaryPassword } : {}),
  };
}

function findUser(db: Db, ref: string): UserRow | undefined {
  const all = listUsers(db);
  if (/^\d+$/.test(ref)) return all.find((u) => u.id === Number(ref));
  const email = ref.trim().toLowerCase();
  return all.find((u) => u.email.toLowerCase() === email);
}
