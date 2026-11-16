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
        if (command === 'seed') console.log(`Seed completato: ${seed(db)} impostazioni inserite`);
        else console.log(`Migrazioni applicate a ${config.databasePath}`);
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
      console.log(`Backup creato: ${r.file} (${mb(r.bytes)})`);
      if (r.removed.length) console.log(`Archivi vecchi eliminati: ${r.removed.join(', ')}`);
      return;
    }
    case 'restore': {
      const file = args.find((a) => !a.startsWith('--'));
      if (!file) throw new Error('Indica il file: restore <archivio.tar.gz> --yes');
      if (!args.includes('--yes')) {
        console.error(
          `Il ripristino sostituisce database e media in ${config.dataDir}.\n` +
            'Ferma prima il server, poi ripeti il comando aggiungendo --yes.',
        );
        process.exitCode = 1;
        return;
      }
      const { kept } = await restoreBackup(config, file);
      console.log(`Ripristino completato. Il database precedente è in ${kept}`);
      return;
    }
    default:
      console.error(
        'Uso: cli <comando>\n' +
          '  migrate                       applica le migrazioni\n' +
          '  seed                          impostazioni iniziali\n' +
          '  backup [--dest DIR] [--keep N] crea un archivio di database e media\n' +
          '  restore <archivio> --yes      ripristina un archivio (a server fermo)',
      );
      process.exitCode = 1;
  }
}

main().catch((err: unknown) => {
  console.error((err as Error).message);
  process.exitCode = 1;
});
