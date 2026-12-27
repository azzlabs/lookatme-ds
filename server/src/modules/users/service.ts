import type { Role, UserDto, UsersListQuery } from '@lookatme/shared';
import { usersListQuerySchema } from '@lookatme/shared';
import { and, count, eq, inArray, type SQL } from 'drizzle-orm';
import { normalizeSearchText, type Db } from '../../db/index.js';
import { users } from '../../db/schema.js';
import { isUniqueViolation } from '../../lib/dbErrors.js';
import { AppError } from '../../lib/errors.js';
import { orderBy, pageOffset, searchCondition } from '../../lib/list.js';

type UserRow = typeof users.$inferSelect;

export function toUserDto(u: UserRow): UserDto {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    role: u.role,
    language: u.language,
    isActive: u.isActive,
    mustChangePassword: u.mustChangePassword,
    lastLoginAt: u.lastLoginAt,
    createdAt: u.createdAt,
    updatedAt: u.updatedAt,
  };
}

export const userSearchText = (name: string, email: string) =>
  normalizeSearchText(`${name} ${email}`);

const SORT_COLUMNS = {
  name: users.name,
  email: users.email,
  role: users.role,
  lastLoginAt: users.lastLoginAt,
};

function whereFor(q: UsersListQuery): SQL | undefined {
  return and(
    searchCondition(users.searchText, q.q),
    q.role?.length ? inArray(users.role, q.role) : undefined,
    q.active === undefined ? undefined : eq(users.isActive, q.active),
  );
}

export function listUsers(db: Db, q: UsersListQuery) {
  const where = whereFor(q);
  const rows = db
    .select()
    .from(users)
    .where(where)
    .orderBy(...orderBy(SORT_COLUMNS, q.sort, q.order, users.id))
    .limit(pageOffset(q).limit)
    .offset(pageOffset(q).offset)
    .all();
  const total = db.select({ n: count() }).from(users).where(where).get()?.n ?? 0;
  return { items: rows.map(toUserDto), total };
}

/** Ids of the users matching the list filters (for bulk actions). */
export function userIdsForFilter(db: Db, filter: Record<string, string>, limit: number): number[] {
  const q = usersListQuerySchema.parse(filter);
  return db
    .select({ id: users.id })
    .from(users)
    .where(whereFor(q))
    .limit(limit)
    .all()
    .map((r) => r.id);
}

export function getUser(db: Db, id: number): UserRow {
  const user = db.select().from(users).where(eq(users.id, id)).get();
  if (!user) throw new AppError('NOT_FOUND', 'errors.users.notFound');
  return user;
}

export function countActiveAdmins(db: Db, excludeId?: number): number {
  const rows = db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.role, 'admin' as Role), eq(users.isActive, true)))
    .all();
  return rows.filter((r) => r.id !== excludeId).length;
}

/** Runs a write turning a duplicate email into a 409. */
export function withEmailConflict<T>(fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    if (isUniqueViolation(err)) {
      throw new AppError('CONFLICT', 'errors.users.emailExists', {
        email: ['errors.users.emailInUse'],
      });
    }
    throw err;
  }
}
