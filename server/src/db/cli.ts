import { loadConfig, loadEnvFile } from '../config.js';
import { createBackup, restoreBackup } from './backup.js';
import { openDatabase, runMigrations } from './index.js';
import { seed } from './seed.js';

loadEnvFile();
const config = loadConfig();
const [command, ...args] = process.argv.slice(2);
const flag = (name: string) => {
  const i = args.indexOf(name);
  return i === -1 ? undefined : (args[i + 1] ?? '');
};

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`;

async function main() {
  switch (command) {
    case 'migrate':
    case 'seed': {
      const db = openDatabase(config.databasePath);
      try {
        runMigrations(db);
        if (command === 'seed') console.log(`Seed completed: ${seed(db)} settings inserted`);
        else console.log(`Migrations applied to ${config.databasePath}`);
      } finally {
        db.$client.close();
      }
      return;
    }
    case 'backup': {
      const keep = flag('--keep');
      const r = await createBackup(config, {
        dest: flag('--dest') || undefined,
        keep: keep === undefined ? undefined : Number(keep),
      });
      console.log(`Backup created: ${r.file} (${mb(r.bytes)})`);
      if (r.removed.length) console.log(`Old archives deleted: ${r.removed.join(', ')}`);
      return;
    }
    case 'restore': {
      const file = args.find((a) => !a.startsWith('--'));
      if (!file) throw new Error('Specify the file: restore <archive.tar.gz> --yes');
      if (!args.includes('--yes')) {
        console.error(
          `Restoring replaces the database and media in ${config.dataDir}.\n` +
            'Stop the server first, then repeat the command adding --yes.',
        );
        process.exitCode = 1;
        return;
      }
      const { kept } = await restoreBackup(config, file);
      console.log(`Restore completed. The previous database is in ${kept}`);
      return;
    }
    default:
      console.error(
        'Usage: cli <command>\n' +
          '  migrate                       applies the migrations\n' +
          '  seed                          initial settings\n' +
          '  backup [--dest DIR] [--keep N] creates an archive of database and media\n' +
          '  restore <archive> --yes       restores an archive (with the server stopped)',
      );
      process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exitCode = 1;
});
