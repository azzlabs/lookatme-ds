import { createHash, randomBytes } from 'node:crypto';
import {
  createTranslator,
  DEFAULT_LANGUAGE,
  hasRole,
  languageFromAcceptHeader,
  MUST_CHANGE_PASSWORD,
  type Language,
  type Role,
  type Translator,
} from '@lookatme/shared';
import { and, eq, lt, ne } from 'drizzle-orm';
import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import type { Db } from '../db/index.js';
import { sessions, users } from '../db/schema.js';
import { AppError } from './errors.js';

export const SESSION_COOKIE = 'lam_sid';
export const SESSION_TTL_MS = 12 * 3600_000;
export const SESSION_REMEMBER_TTL_MS = 30 * 24 * 3600_000;
/** `last_used_at` is written at most once every... */
const LAST_USED_RESOLUTION_MS = 60_000;

export interface AuthUser {
  id: number;
  email: string;
  name: string;
  role: Role;
  language: Language;
  mustChangePassword: boolean;
  lastLoginAt: number | null;
}

export interface AuthSession {
  id: string;
  remember: boolean;
  expiresAt: number;
}

declare module 'fastify' {
  interface FastifyRequest {
    user: AuthUser | null;
    session: AuthSession | null;
    /** Language of the responses: the user's, otherwise from Accept-Language, otherwise English. */
    lang: Language;
  }
}

/** Translator in the request's language (error messages, texts in responses). */
export const requestT = (request: FastifyRequest): Translator => createTranslator(request.lang);

const hashToken = (token: string) => createHash('sha256').update(token).digest('hex');
const ttl = (remember: boolean) => (remember ? SESSION_REMEMBER_TTL_MS : SESSION_TTL_MS);

export function cookieOptions(secure: boolean, remember: boolean, expiresAt: number) {
  return {
    path: '/',
    httpOnly: true,
    sameSite: 'lax' as const,
    secure,
    signed: true,
    // Without "Remember me" the cookie lasts for the browser session.
    ...(remember ? { expires: new Date(expiresAt) } : {}),
  };
}

export class SessionService {
  constructor(
    private readonly db: Db,
    private readonly secureCookies: boolean,
  ) {}

  /** Creates a session and sets the cookie. */
  create(reply: FastifyReply, request: FastifyRequest, userId: number, remember: boolean): void {
    const token = randomBytes(32).toString('base64url');
    const now = Date.now();
    const expiresAt = now + ttl(remember);
    this.db
      .insert(sessions)
      .values({
        id: hashToken(token),
        userId,
        remember,
        expiresAt,
        ip: request.ip,
        userAgent: request.headers['user-agent']?.slice(0, 500) ?? null,
        createdAt: now,
        lastUsedAt: now,
      })
      .run();
    reply.setCookie(SESSION_COOKIE, token, cookieOptions(this.secureCookies, remember, expiresAt));
  }

  /** Reads the cookie and loads user and session; renews the expiry (sliding). */
  load(request: FastifyRequest, reply: FastifyReply): void {
    request.user = null;
    request.session = null;
    const raw = request.cookies[SESSION_COOKIE];
    if (!raw) return;
    const unsigned = request.unsignCookie(raw);
    if (!unsigned.valid || !unsigned.value) return;

    const id = hashToken(unsigned.value);
    const row = this.db
      .select({ session: sessions, user: users })
      .from(sessions)
      .innerJoin(users, eq(users.id, sessions.userId))
      .where(eq(sessions.id, id))
      .get();
    if (!row) return;

    const now = Date.now();
    if (row.session.expiresAt <= now || !row.user.isActive) {
      this.db.delete(sessions).where(eq(sessions.id, id)).run();
      reply.clearCookie(SESSION_COOKIE, { path: '/' });
      return;
    }

    const duration = ttl(row.session.remember);
    let expiresAt = row.session.expiresAt;
    const renew = expiresAt - now < duration / 2;
    if (renew) expiresAt = now + duration;
    if (renew || now - row.session.lastUsedAt > LAST_USED_RESOLUTION_MS) {
      this.db.update(sessions).set({ expiresAt, lastUsedAt: now }).where(eq(sessions.id, id)).run();
    }
    if (renew) {
      reply.setCookie(
        SESSION_COOKIE,
        unsigned.value,
        cookieOptions(this.secureCookies, row.session.remember, expiresAt),
      );
    }

    const u = row.user;
    request.user = {
      id: u.id,
      email: u.email,
      name: u.name,
      role: u.role,
      language: u.language,
      mustChangePassword: u.mustChangePassword,
      lastLoginAt: u.lastLoginAt,
    };
    request.session = { id, remember: row.session.remember, expiresAt };
  }

  destroyCurrent(request: FastifyRequest, reply: FastifyReply): void {
    if (request.session) {
      this.db.delete(sessions).where(eq(sessions.id, request.session.id)).run();
    }
    reply.clearCookie(SESSION_COOKIE, { path: '/' });
  }

  destroyAllForUser(userId: number, exceptSessionId?: string): void {
    this.db
      .delete(sessions)
      .where(
        exceptSessionId
          ? and(eq(sessions.userId, userId), ne(sessions.id, exceptSessionId))
          : eq(sessions.userId, userId),
      )
      .run();
  }

  purgeExpired(): number {
    return this.db.delete(sessions).where(lt(sessions.expiresAt, Date.now())).run().changes;
  }
}

/** Paths allowed while the user still has to change their password. */
const ALLOWED_WHEN_MUST_CHANGE = new Set([
  'GET /api/auth/me',
  'POST /api/auth/me/password',
  'POST /api/auth/logout',
  'GET /api/settings',
]);

/** preHandler: requires an authenticated user with at least the given role. */
export function requireRole(role: Role): preHandlerHookHandler {
  return async (request) => {
    const user = request.user;
    if (!user) throw new AppError('UNAUTHENTICATED', 'errors.authRequired');
    const routeKey = `${request.method} ${request.routeOptions.url}`;
    if (user.mustChangePassword && !ALLOWED_WHEN_MUST_CHANGE.has(routeKey)) {
      throw new AppError('FORBIDDEN', 'errors.mustChangePassword', {
        reason: MUST_CHANGE_PASSWORD,
      });
    }
    if (!hasRole(user.role, role)) {
      throw new AppError('FORBIDDEN', 'errors.forbidden');
    }
  };
}

export const requireAuth = requireRole('viewer');

/** Authenticated user (to be used in handlers protected by requireRole). */
export function currentUser(request: FastifyRequest): AuthUser {
  if (!request.user) throw new AppError('UNAUTHENTICATED', 'errors.authRequired');
  return request.user;
}

const UNSAFE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/**
 * Hooks common to the APIs: CSRF protection via header and session loading.
 */
export function registerAuth(app: FastifyInstance, sessionService: SessionService): void {
  app.decorateRequest('user', null);
  app.decorateRequest('session', null);
  app.decorateRequest('lang', DEFAULT_LANGUAGE);

  app.addHook('onRequest', async (request, reply) => {
    if (!request.url.startsWith('/api/')) return;
    request.lang = languageFromAcceptHeader(request.headers['accept-language']) ?? DEFAULT_LANGUAGE;
    if (UNSAFE_METHODS.has(request.method) && request.headers['x-requested-with'] !== 'lookatme') {
      throw new AppError('FORBIDDEN', 'errors.csrfHeader');
    }
    sessionService.load(request, reply);
    if (request.user) request.lang = request.user.language;
  });
}
