import type { HealthResponse } from '@lookatme/shared';
import type { FastifyInstance } from 'fastify';
import { checkDatabase, type Db } from '../db/index.js';
import { AppError } from '../lib/errors.js';

export function healthRoutes(app: FastifyInstance, opts: { db: Db; version: string }): void {
  app.get('/api/health', async (): Promise<HealthResponse> => {
    if (!checkDatabase(opts.db)) throw new AppError('INTERNAL_ERROR', 'errors.databaseUnavailable');
    return {
      status: 'ok',
      version: opts.version,
      uptimeSec: Math.round(process.uptime()),
      database: 'ok',
    };
  });
}
