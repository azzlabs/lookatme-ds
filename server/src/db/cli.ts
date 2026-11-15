import { loadConfig, loadEnvFile } from '../config.js';
import { openDatabase, runMigrations } from './index.js';
import { seed } from './seed.js';

loadEnvFile();
const config = loadConfig();
const command = process.argv[2];

const db = openDatabase(config.databasePath);
try {
  switch (command) {
    case 'migrate':
      runMigrations(db);
      console.log(`Migrazioni applicate a ${config.databasePath}`);
      break;
    case 'seed': {
      runMigrations(db);
      const n = seed(db);
      console.log(`Seed completato: ${n} impostazioni inserite`);
      break;
    }
    default:
      console.error('Uso: cli.ts <migrate|seed>');
      process.exitCode = 1;
  }
} finally {
  db.$client.close();
}
