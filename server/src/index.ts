import { buildApp } from './app.js';
import { loadConfig, loadEnvFile } from './config.js';
import { openDatabase, runMigrations } from './db/index.js';
import { seed } from './db/seed.js';

loadEnvFile();
const config = loadConfig();

const db = openDatabase(config.databasePath);
runMigrations(db);
seed(db);

const app = await buildApp({ config, db });

let closing = false;
async function shutdown(signal: string) {
  if (closing) return;
  closing = true;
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
