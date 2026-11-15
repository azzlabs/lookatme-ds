import {
  createUserSchema,
  updateUserSchema,
  usersBulkSchema,
  usersListQuerySchema,
  type BulkResult,
  type CreateUserResponse,
  type ResetPasswordResponse,
} from '@lookatme/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { users } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireRole } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { listResponse, resolveSelection } from '../../lib/list.js';
import { generateTemporaryPassword, hashPassword } from '../../lib/password.js';
import {
  countActiveAdmins,
  getUser,
  listUsers,
  toUserDto,
  userIdsForFilter,
  userSearchText,
  withEmailConflict,
} from './service.js';

const idParams = z.object({ id: z.coerce.number().int().positive() });

export function usersRoutes(app: FastifyInstance, { db, sessions, realtime }: AppContext): void {
  const admin = { preHandler: requireRole('admin') };

  app.get('/api/users', admin, async (request) => {
    const q = usersListQuerySchema.parse(request.query);
    const { items, total } = listUsers(db, q);
    return listResponse(items, total, q);
  });

  app.get('/api/users/:id', admin, async (request) => {
    const { id } = idParams.parse(request.params);
    return toUserDto(getUser(db, id));
  });

  app.post('/api/users', admin, async (request, reply): Promise<CreateUserResponse> => {
    const me = currentUser(request);
    const input = createUserSchema.parse(request.body);
    const temporaryPassword = input.password ? undefined : generateTemporaryPassword();
    const passwordHash = await hashPassword(input.password ?? temporaryPassword!);

    const row = withEmailConflict(() =>
      db
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          role: input.role,
          passwordHash,
          mustChangePassword: temporaryPassword ? true : input.mustChangePassword,
          searchText: userSearchText(input.name, input.email),
        })
        .returning()
        .get(),
    );
    audit(db, {
      userId: me.id,
      action: 'create',
      entity: 'user',
      entityId: row.id,
      details: { email: row.email, role: row.role },
    });
    reply.status(201);
    return { user: toUserDto(row), ...(temporaryPassword ? { temporaryPassword } : {}) };
  });

  app.patch('/api/users/:id', admin, async (request) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const input = updateUserSchema.parse(request.body);
    const user = getUser(db, id);

    if (id === me.id) {
      if (input.isActive === false) {
        throw new AppError('CONFLICT', 'Non puoi disattivare il tuo account');
      }
      if (input.role && input.role !== user.role) {
        throw new AppError('CONFLICT', 'Non puoi cambiare il tuo ruolo');
      }
    }
    const losesAdmin =
      user.role === 'admin' &&
      user.isActive &&
      ((input.role && input.role !== 'admin') || input.isActive === false);
    if (losesAdmin && countActiveAdmins(db, id) === 0) {
      throw new AppError('CONFLICT', 'Deve esistere almeno un amministratore attivo');
    }

    const name = input.name ?? user.name;
    const email = input.email ?? user.email;
    const updated = withEmailConflict(() =>
      db
        .update(users)
        .set({ ...input, searchText: userSearchText(name, email), updatedAt: Date.now() })
        .where(eq(users.id, id))
        .returning()
        .get(),
    );
    if (input.isActive === false) {
      sessions.destroyAllForUser(id);
      realtime.disconnectUser(id);
    }

    audit(db, { userId: me.id, action: 'update', entity: 'user', entityId: id, details: input });
    return toUserDto(updated!);
  });

  app.post(
    '/api/users/:id/reset-password',
    admin,
    async (request): Promise<ResetPasswordResponse> => {
      const me = currentUser(request);
      const { id } = idParams.parse(request.params);
      getUser(db, id);
      const temporaryPassword = generateTemporaryPassword();
      db.update(users)
        .set({
          passwordHash: await hashPassword(temporaryPassword),
          mustChangePassword: true,
          updatedAt: Date.now(),
        })
        .where(eq(users.id, id))
        .run();
      sessions.destroyAllForUser(id, id === me.id ? request.session?.id : undefined);
      audit(db, { userId: me.id, action: 'password_reset', entity: 'user', entityId: id });
      return { temporaryPassword };
    },
  );

  app.delete('/api/users/:id', admin, async (request, reply) => {
    const me = currentUser(request);
    const { id } = idParams.parse(request.params);
    const user = getUser(db, id);
    if (id === me.id) throw new AppError('CONFLICT', 'Non puoi eliminare il tuo account');
    if (user.role === 'admin' && user.isActive && countActiveAdmins(db, id) === 0) {
      throw new AppError('CONFLICT', 'Deve esistere almeno un amministratore attivo');
    }
    db.delete(users).where(eq(users.id, id)).run();
    realtime.disconnectUser(id);
    audit(db, {
      userId: me.id,
      action: 'delete',
      entity: 'user',
      entityId: id,
      details: { email: user.email },
    });
    return reply.status(204).send();
  });

  app.post('/api/users/bulk', admin, async (request): Promise<BulkResult> => {
    const me = currentUser(request);
    const { selection, action } = usersBulkSchema.parse(request.body);
    const ids = resolveSelection(selection, (filter, limit) => userIdsForFilter(db, filter, limit));
    const rows = ids.length ? db.select().from(users).where(inArray(users.id, ids)).all() : [];

    const skipped: BulkResult['skipped'] = [];
    const toChange: number[] = [];
    const activate = action.type === 'activate';

    let remainingAdmins = countActiveAdmins(db);
    for (const u of rows) {
      if (u.isActive === activate) continue;
      if (!activate) {
        if (u.id === me.id) {
          skipped.push({ id: u.id, reason: 'Non puoi disattivare il tuo account' });
          continue;
        }
        if (u.role === 'admin') {
          if (remainingAdmins <= 1) {
            skipped.push({ id: u.id, reason: 'Deve restare almeno un amministratore attivo' });
            continue;
          }
          remainingAdmins--;
        }
      }
      toChange.push(u.id);
    }

    db.transaction((tx) => {
      if (toChange.length) {
        tx.update(users)
          .set({ isActive: activate, updatedAt: Date.now() })
          .where(inArray(users.id, toChange))
          .run();
      }
    });
    if (!activate) {
      for (const id of toChange) {
        sessions.destroyAllForUser(id);
        realtime.disconnectUser(id);
      }
    }

    audit(db, {
      userId: me.id,
      action: 'bulk',
      entity: 'user',
      details: { action: action.type, ids: toChange, skipped: skipped.map((s) => s.id) },
    });
    return { affected: toChange.length, skipped };
  });
}
