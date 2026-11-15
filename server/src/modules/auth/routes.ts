import {
  changePasswordSchema,
  loginSchema,
  setupSchema,
  updateMeSchema,
  type MeDto,
  type SessionDto,
  type SetupStatusDto,
} from '@lookatme/shared';
import { count, desc, eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { sessions as sessionsTable, users } from '../../db/schema.js';
import { audit } from '../../lib/audit.js';
import { currentUser, requireAuth, type AuthUser } from '../../lib/auth.js';
import { AppError } from '../../lib/errors.js';
import { hashPassword, verifyDummy, verifyPassword } from '../../lib/password.js';
import { LOGIN_MAX_PER_EMAIL, LOGIN_MAX_PER_IP } from '../../lib/rateLimit.js';
import { updateSettings } from '../../lib/settings.js';
import { getUser, toUserDto, userSearchText, withEmailConflict } from '../users/service.js';

const toMe = (u: AuthUser | ReturnType<typeof toUserDto>): MeDto => ({
  id: u.id,
  email: u.email,
  name: u.name,
  role: u.role,
  mustChangePassword: u.mustChangePassword,
  lastLoginAt: u.lastLoginAt,
});

const INVALID_CREDENTIALS = 'Email o password non corretti';

export function authRoutes(app: FastifyInstance, ctx: AppContext): void {
  const { db, sessions, loginLimiter, realtime } = ctx;
  const userCount = () => db.select({ n: count() }).from(users).get()?.n ?? 0;

  // ── Configurazione iniziale ──────────────────────────────────────────────
  app.get('/api/setup', async (): Promise<SetupStatusDto> => ({ needsSetup: userCount() === 0 }));

  app.post('/api/setup', async (request, reply): Promise<MeDto> => {
    if (userCount() > 0)
      throw new AppError('CONFLICT', 'La configurazione iniziale è già stata fatta');
    const input = setupSchema.parse(request.body);
    const passwordHash = await hashPassword(input.password);

    const user = db.transaction((tx) => {
      // Ricontrollo dentro la transazione: due richieste contemporanee non creano due admin.
      if ((tx.select({ n: count() }).from(users).get()?.n ?? 0) > 0) {
        throw new AppError('CONFLICT', 'La configurazione iniziale è già stata fatta');
      }
      return tx
        .insert(users)
        .values({
          name: input.name,
          email: input.email,
          passwordHash,
          role: 'admin',
          searchText: userSearchText(input.name, input.email),
          lastLoginAt: Date.now(),
        })
        .returning()
        .get();
    });
    updateSettings(db, { timezone: input.timezone });
    sessions.create(reply, request, user.id, false);
    audit(db, { userId: user.id, action: 'setup', entity: 'user', entityId: user.id });
    reply.status(201);
    return toMe(toUserDto(user));
  });

  // ── Login / logout ───────────────────────────────────────────────────────
  app.post('/api/auth/login', async (request, reply): Promise<MeDto> => {
    const input = loginSchema.parse(request.body);
    const ipKey = `ip:${request.ip}`;
    const emailKey = `email:${input.email}`;
    if (
      loginLimiter.isBlocked(ipKey, LOGIN_MAX_PER_IP) ||
      loginLimiter.isBlocked(emailKey, LOGIN_MAX_PER_EMAIL)
    ) {
      throw new AppError('RATE_LIMITED', 'Troppi tentativi falliti. Riprova tra qualche minuto.');
    }

    const user = db.select().from(users).where(eq(users.email, input.email)).get();
    const ok = user
      ? await verifyPassword(user.passwordHash, input.password)
      : await verifyDummy(input.password);

    if (!user || !ok) {
      loginLimiter.record(ipKey);
      loginLimiter.record(emailKey);
      audit(db, {
        userId: user?.id ?? null,
        action: 'login_failed',
        details: { email: input.email, ip: request.ip },
      });
      throw new AppError('UNAUTHENTICATED', INVALID_CREDENTIALS);
    }
    if (!user.isActive) {
      throw new AppError('FORBIDDEN', 'Account disattivato. Contatta un amministratore.');
    }

    loginLimiter.reset(emailKey);
    const now = Date.now();
    db.update(users).set({ lastLoginAt: now }).where(eq(users.id, user.id)).run();
    sessions.create(reply, request, user.id, input.remember);
    audit(db, { userId: user.id, action: 'login', details: { ip: request.ip } });
    return toMe(toUserDto({ ...user, lastLoginAt: now }));
  });

  app.post('/api/auth/logout', { preHandler: requireAuth }, async (request, reply) => {
    const me = currentUser(request);
    if (request.session) realtime.disconnectSession(request.session.id);
    sessions.destroyCurrent(request, reply);
    audit(db, { userId: me.id, action: 'logout' });
    return reply.status(204).send();
  });

  // ── Profilo ──────────────────────────────────────────────────────────────
  app.get('/api/auth/me', { preHandler: requireAuth }, async (request) =>
    toMe(currentUser(request)),
  );

  app.patch('/api/auth/me', { preHandler: requireAuth }, async (request): Promise<MeDto> => {
    const me = currentUser(request);
    const input = updateMeSchema.parse(request.body);
    const updated = withEmailConflict(() =>
      db
        .update(users)
        .set({
          ...input,
          searchText: userSearchText(input.name, input.email),
          updatedAt: Date.now(),
        })
        .where(eq(users.id, me.id))
        .returning()
        .get(),
    );
    audit(db, { userId: me.id, action: 'update', entity: 'user', entityId: me.id, details: input });
    return toMe(toUserDto(updated!));
  });

  app.post('/api/auth/me/password', { preHandler: requireAuth }, async (request, reply) => {
    const me = currentUser(request);
    const input = changePasswordSchema.parse(request.body);
    const user = getUser(db, me.id);
    if (!(await verifyPassword(user.passwordHash, input.currentPassword))) {
      throw new AppError('VALIDATION_ERROR', 'La password attuale non è corretta', {
        currentPassword: ['Password non corretta'],
      });
    }
    if (input.newPassword === input.currentPassword) {
      throw new AppError(
        'VALIDATION_ERROR',
        'La nuova password deve essere diversa da quella attuale',
        {
          newPassword: ['Deve essere diversa da quella attuale'],
        },
      );
    }
    if (input.newPassword.trim().toLowerCase() === user.email) {
      throw new AppError('VALIDATION_ERROR', "La password non può essere uguale all'email", {
        newPassword: ["Non può essere uguale all'email"],
      });
    }
    db.update(users)
      .set({
        passwordHash: await hashPassword(input.newPassword),
        mustChangePassword: false,
        updatedAt: Date.now(),
      })
      .where(eq(users.id, me.id))
      .run();
    sessions.destroyAllForUser(me.id, request.session?.id);
    audit(db, { userId: me.id, action: 'password_change', entity: 'user', entityId: me.id });
    return reply.status(204).send();
  });

  // ── Sessioni ─────────────────────────────────────────────────────────────
  app.get(
    '/api/auth/me/sessions',
    { preHandler: requireAuth },
    async (request): Promise<SessionDto[]> => {
      const me = currentUser(request);
      const rows = db
        .select()
        .from(sessionsTable)
        .where(eq(sessionsTable.userId, me.id))
        .orderBy(desc(sessionsTable.lastUsedAt))
        .all();
      return rows
        .filter((s) => s.expiresAt > Date.now())
        .map((s) => ({
          id: s.id,
          ip: s.ip,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
          lastUsedAt: s.lastUsedAt,
          expiresAt: s.expiresAt,
          current: s.id === request.session?.id,
        }));
    },
  );

  app.delete('/api/auth/me/sessions/:id', { preHandler: requireAuth }, async (request, reply) => {
    const me = currentUser(request);
    const { id } = z.object({ id: z.string().regex(/^[0-9a-f]{64}$/) }).parse(request.params);
    if (id === request.session?.id) {
      throw new AppError('CONFLICT', 'Per chiudere la sessione corrente usa "Esci"');
    }
    const session = db.select().from(sessionsTable).where(eq(sessionsTable.id, id)).get();
    if (!session || session.userId !== me.id)
      throw new AppError('NOT_FOUND', 'Sessione non trovata');
    db.delete(sessionsTable).where(eq(sessionsTable.id, id)).run();
    return reply.status(204).send();
  });

  app.post(
    '/api/auth/me/sessions/revoke-others',
    { preHandler: requireAuth },
    async (request, reply) => {
      const me = currentUser(request);
      sessions.destroyAllForUser(me.id, request.session?.id);
      return reply.status(204).send();
    },
  );
}
