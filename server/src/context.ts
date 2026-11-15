import type { Config } from './config.js';
import type { Db } from './db/index.js';
import type { SessionService } from './lib/auth.js';
import type { FailureLimiter } from './lib/rateLimit.js';

/** Dipendenze condivise passate ai moduli delle rotte. */
export interface AppContext {
  config: Config;
  db: Db;
  sessions: SessionService;
  loginLimiter: FailureLimiter;
}
