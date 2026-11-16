import { buildApp } from './app.js';
import { scheduleDailyBackup } from './db/backup.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase, runMigrations } from './db/index.js';
import { seed } from './db/seed.js';

loadEnvFile();
const config = loadConfig();

const db = openDatabase(config.databasePath);
runMigrations(db);
seed(db);

const { app, ctx } = await buildApp({ config, db });

// Pulizia periodica di sessioni scadute e contatori dei tentativi di login.
const housekeeping = setInterval(() => {
  ctx.sessions.purgeExpired();
  ctx.loginLimiter.prune();
}, 3600_000);
housekeeping.unref();
ctx.sessions.purgeExpired();
// Riprende le importazioni interrotte da un riavvio.
ctx.importRunner.resumePending();
const stopBackups = scheduleDailyBackup(config, app.log);

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
  clearInterval(housekeeping);
  stopBackups();
  app.log.info({ signal }, 'Arresto in corso');
  try {
    await app.close();
  } finally {
    db.$client.close();
  }
}
process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

try {
  await app.listen({ port: config.port, host: config.host });
} catch (err) {
  app.log.error(err);
  db.$client.close();
  process.exit(1);
}
