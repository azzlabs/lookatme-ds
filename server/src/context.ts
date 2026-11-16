import type { Config } from './config.js';
import type { Db } from './db/index.js';
import type { SessionService } from './lib/auth.js';
import type { FailureLimiter } from './lib/rateLimit.js';
import type { ImportRunner } from './modules/imports/runner.js';
import type { AdminHub } from './realtime/adminHub.js';
import type { PlayerHub } from './realtime/playerHub.js';
import type { Fetcher } from './lib/outbound.js';
import type { CounterHub } from './modules/counters/hub.js';
import type { DataSourceManager } from './modules/widgets/sources.js';

/** Dipendenze condivise passate ai moduli delle rotte. */
export interface AppContext {
  config: Config;
  db: Db;
  sessions: SessionService;
  loginLimiter: FailureLimiter;
  realtime: AdminHub;
  importRunner: ImportRunner;
  players: PlayerHub;
  sources: DataSourceManager;
  fetcher: Fetcher;
  /** Pagine degli operatori dei contatori collegate. */
  counters: CounterHub;
}
