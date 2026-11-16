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
import { PlayerHub, type PlayerHubOptions } from './realtime/playerHub.js';
import { channelsRoutes } from './modules/channels/routes.js';
import { playerRoutes } from './modules/player/routes.js';
import { screensRoutes } from './modules/screens/routes.js';
import { schedulesRoutes } from './modules/schedules/routes.js';
import { widgetsRoutes } from './modules/widgets/routes.js';
import { DataSourceManager } from './modules/widgets/sources.js';
import { createFetcher, type Fetcher } from './lib/outbound.js';
import { realtimeRoutes } from './realtime/routes.js';
import { healthRoutes } from './routes/health.js';
import { CounterHub } from './modules/counters/hub.js';
import { countersRoutes } from './modules/counters/routes.js';
import { counterData } from './modules/counters/service.js';
import { registerClient, registerMediaFiles } from './static.js';

export const VERSION = '0.1.0';

/** Segreto usato solo in sviluppo e nei test: in produzione SESSION_SECRET è obbligatoria. */
const DEV_COOKIE_SECRET = 'lookatme-dev-secret-not-for-production-use';

export interface AppDeps {
  config: Config;
  db: Db;
  /** Richieste esterne (i test le sostituiscono con risposte finte). */
  fetcher?: Fetcher;
  /** Tempi dell'hub dei player (i test li accorciano). */
  playerHub?: PlayerHubOptions;
}

export interface BuiltApp {
  app: FastifyInstance;
  ctx: AppContext;
}

export async function buildApp({
  config,
  db,
  playerHub,
  fetcher: customFetcher,
}: AppDeps): Promise<BuiltApp> {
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
  const fetcher = customFetcher ?? createFetcher({ allowPrivate: config.outboundAllowPrivate });
  const sources = new DataSourceManager({
    fetcher,
    log: app.log,
    local: (ref) => counterData(db, Number(ref.params.id)),
  });
  const counterHub = new CounterHub();
  const counterHeartbeat = setInterval(() => counterHub.heartbeat(), 30_000);
  counterHeartbeat.unref();
  const ctx: AppContext = {
    config,
    db,
    sessions: new SessionService(db, config.cookieSecure),
    loginLimiter: new FailureLimiter(LOGIN_WINDOW_MS),
    realtime,
    importRunner: new ImportRunner({ db, config, realtime, log: app.log }),
    players: new PlayerHub({ db, admin: realtime, log: app.log, sources }, playerHub),
    sources,
    fetcher,
    counters: counterHub,
  };
  // Le modifiche ai contenuti fanno ricalcolare i manifest degli schermi collegati.
  const PLAYER_ENTITIES = new Set([
    'slides',
    'media',
    'channels',
    'screens',
    'schedules',
    'settings',
  ]);
  realtime.onDataChanged = (entity) => {
    if (PLAYER_ENTITIES.has(entity)) ctx.players.scheduleRefresh();
  };
  ctx.players.start();
  sources.start();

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
  channelsRoutes(app, ctx);
  screensRoutes(app, ctx);
  schedulesRoutes(app, ctx);
  widgetsRoutes(app, ctx);
  countersRoutes(app, ctx);
  playerRoutes(app, ctx);
  realtimeRoutes(app, ctx);

  await registerMediaFiles(app, config);
  await registerClient(app, config.clientDistDir);

  app.addHook('onClose', async () => {
    await ctx.importRunner.stop();
    ctx.players.stop();
    sources.stop();
    realtime.closeAll();
    clearInterval(counterHeartbeat);
    counterHub.closeAll();
  });

  return { app, ctx };
}
