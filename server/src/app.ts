import fastifyCookie from '@fastify/cookie';
import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { AppContext } from './context.js';
import type { Db } from './db/index.js';
import { registerAuth, SessionService } from './lib/auth.js';
import { registerErrorHandling } from './lib/errors.js';
import { FailureLimiter, LOGIN_WINDOW_MS } from './lib/rateLimit.js';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { usersRoutes } from './modules/users/routes.js';
import { healthRoutes } from './routes/health.js';
import { registerClient } from './static.js';

export const VERSION = '0.1.0';

/** Segreto usato solo in sviluppo e nei test: in produzione SESSION_SECRET è obbligatoria. */
const DEV_COOKIE_SECRET = 'lookatme-dev-secret-not-for-production-use';

export interface AppDeps {
  config: Config;
  db: Db;
}

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function buildApp({ config, db }: AppDeps): Promise<BuiltApp> {
  const app = Fastify({
    trustProxy: config.trustProxy,
    bodyLimit: 1024 * 1024,
    logger:
      config.env === 'test'
        ? false
        : {
            level: config.logLevel,
            transport:
              config.env === 'development'
                ? {
                    target: 'pino-pretty',
                    options: { translateTime: 'HH:MM:ss', ignore: 'pid,hostname' },
                  }
                : undefined,
          },
  });

  const ctx: AppContext = {
    config,
    db,
    sessions: new SessionService(db, config.cookieSecure),
    loginLimiter: new FailureLimiter(LOGIN_WINDOW_MS),
  };

  registerErrorHandling(app);
  await app.register(fastifyCookie, { secret: config.sessionSecret ?? DEV_COOKIE_SECRET });
  registerAuth(app, ctx.sessions);

  healthRoutes(app, { db, version: VERSION });
  authRoutes(app, ctx);
  usersRoutes(app, ctx);
  settingsRoutes(app, ctx);
  auditRoutes(app, ctx);

  await registerClient(app, config.clientDistDir);

  return { app, ctx };
}
