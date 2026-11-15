import fastifyCookie from '@fastify/cookie';
import fastifyMultipart from '@fastify/multipart';
import fastifyWebsocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { ensureDataDirs, type Config } from './config.js';
import type { AppContext } from './context.js';
import type { Db } from './db/index.js';
import { registerAuth, SessionService } from './lib/auth.js';
import { registerErrorHandling } from './lib/errors.js';
import { FailureLimiter, LOGIN_WINDOW_MS } from './lib/rateLimit.js';
import { auditRoutes } from './modules/audit/routes.js';
import { authRoutes } from './modules/auth/routes.js';
import { importsRoutes } from './modules/imports/routes.js';
import { ImportRunner } from './modules/imports/runner.js';
import { mediaRoutes } from './modules/media/routes.js';
import { settingsRoutes } from './modules/settings/routes.js';
import { slidesRoutes } from './modules/slides/routes.js';
import { tagsRoutes } from './modules/tags/routes.js';
import { usersRoutes } from './modules/users/routes.js';
import { AdminHub } from './realtime/adminHub.js';
import { realtimeRoutes } from './realtime/routes.js';
import { healthRoutes } from './routes/health.js';
import { registerClient, registerMediaFiles } from './static.js';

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
  ensureDataDirs(config);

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

  const realtime = new AdminHub();
  const ctx: AppContext = {
    config,
    db,
    sessions: new SessionService(db, config.cookieSecure),
    loginLimiter: new FailureLimiter(LOGIN_WINDOW_MS),
    realtime,
    importRunner: new ImportRunner({ db, config, realtime, log: app.log }),
  };

  registerErrorHandling(app);
  await app.register(fastifyCookie, { secret: config.sessionSecret ?? DEV_COOKIE_SECRET });
  await app.register(fastifyMultipart, {
    limits: { fileSize: config.maxUploadBytes, files: 100, fields: 20 },
  });
  await app.register(fastifyWebsocket, { options: { maxPayload: 64 * 1024 } });
  registerAuth(app, ctx.sessions);

  healthRoutes(app, { db, version: VERSION });
  authRoutes(app, ctx);
  usersRoutes(app, ctx);
  settingsRoutes(app, ctx);
  auditRoutes(app, ctx);
  mediaRoutes(app, ctx);
  tagsRoutes(app, ctx);
  slidesRoutes(app, ctx);
  importsRoutes(app, ctx);
  realtimeRoutes(app, ctx);

  await registerMediaFiles(app, config);
  await registerClient(app, config.clientDistDir);

  app.addHook('onClose', async () => {
    await ctx.importRunner.stop();
    realtime.closeAll();
  });

  return { app, ctx };
}
