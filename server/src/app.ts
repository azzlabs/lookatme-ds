import Fastify, { type FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import type { Db } from './db/index.js';
import { registerErrorHandling } from './lib/errors.js';
import { healthRoutes } from './routes/health.js';
import { registerClient } from './static.js';

export const VERSION = '0.1.0';

export interface AppDeps {
  config: Config;
  db: Db;
}

export async function buildApp({ config, db }: AppDeps): Promise<FastifyInstance> {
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

  registerErrorHandling(app);
  healthRoutes(app, { db, version: VERSION });
  await registerClient(app, config.clientDistDir);

  return app;
}
