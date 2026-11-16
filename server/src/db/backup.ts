import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import type { Config } from '../config.js';

const run = promisify(execFile);

/**
 * Backup e ripristino (vedi specs/01-architettura.md#deploy).
 * Archivio .tar.gz con una copia consistente del database (API di backup di SQLite,
 * anche a server acceso), i media e le miniature.
 */

export const backupDir = (config: Config) => config.backupDir;
const NAME = /^lookatme-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}\.tar\.gz$/;

export interface BackupResult {
  file: string;
  bytes: number;
  removed: string[];
}

export async function createBackup(
  config: Config,
  opts: { dest?: string; keep?: number; now?: Date } = {},
): Promise<BackupResult> {
  const dir = opts.dest ?? config.backupDir;
  await mkdir(dir, { recursive: true });
  await mkdir(config.tmpDir, { recursive: true });
  const stamp = (opts.now ?? new Date()).toISOString().slice(0, 19).replace(/:/g, '-');
  const file = path.join(dir, `lookatme-${stamp}.tar.gz`);
  const work = await mkdtemp(path.join(config.tmpDir, 'backup-'));
  try {
    const db = new Database(config.databasePath, { readonly: true, fileMustExist: true });
    try {
      await db.backup(path.join(work, 'database.sqlite'));
    } finally {
      db.close();
    }
    await writeFile(
      path.join(work, 'backup.json'),
      JSON.stringify({ app: 'lookatme-ds', createdAt: new Date().toISOString() }, null, 2),
    );
    const dataParts = ['media', 'thumbs'].filter((d) => existsSync(path.join(config.dataDir, d)));
    await run('tar', [
      '-czf',
      file,
      '-C',
      work,
      'database.sqlite',
      'backup.json',
      ...(dataParts.length ? ['-C', config.dataDir, ...dataParts] : []),
    ]);
  } finally {
    await rm(work, { recursive: true, force: true });
  }
  const removed = await pruneBackups(dir, opts.keep ?? config.backupKeep);
  return { file, bytes: (await stat(file)).size, removed };
}

/** Tiene solo gli ultimi `keep` archivi (0 = tutti). */
export async function pruneBackups(dir: string, keep: number): Promise<string[]> {
  if (keep <= 0) return [];
  const files = (await readdir(dir)).filter((f) => NAME.test(f)).sort();
  const old = files.slice(0, Math.max(0, files.length - keep));
  await Promise.all(old.map((f) => rm(path.join(dir, f), { force: true })));
  return old;
}

/**
 * Ripristina un archivio nella cartella dei dati. Il server deve essere fermo.
 * Il database attuale viene conservato come database.sqlite.before-restore-<data>.
 */
export async function restoreBackup(config: Config, archive: string): Promise<{ kept: string }> {
  const { stdout } = await run('tar', ['-tzf', archive]);
  const entries = stdout.split('\n').map((l) => l.replace(/^\.\//, '').trim());
  if (!entries.includes('database.sqlite')) {
    throw new Error("L'archivio non contiene database.sqlite: non è un backup di LookAtMe-DS");
  }
  if (entries.some((e) => e.startsWith('/') || e.split('/').includes('..'))) {
    throw new Error("L'archivio contiene percorsi non validi");
  }
  await mkdir(config.dataDir, { recursive: true });
  const stamp = new Date().toISOString().slice(0, 19).replace(/:/g, '-');
  const kept = `${config.databasePath}.before-restore-${stamp}`;
  if (existsSync(config.databasePath)) await rename(config.databasePath, kept);
  for (const suffix of ['-wal', '-shm']) {
    await rm(`${config.databasePath}${suffix}`, { force: true });
  }
  await run('tar', ['-xzf', archive, '-C', config.dataDir, '--exclude', 'backup.json']);
  const restored = path.join(config.dataDir, 'database.sqlite');
  if (restored !== config.databasePath) await rename(restored, config.databasePath);
  return { kept };
}

/** Prossimo istante (ora locale del server) alle `hh:mm`. */
export function nextDailyRun(at: string, from: Date = new Date()): Date {
  const [h, m] = at.split(':').map(Number) as [number, number];
  const next = new Date(from);
  next.setHours(h, m, 0, 0);
  if (next <= from) next.setDate(next.getDate() + 1);
  return next;
}

/** Backup giornaliero automatico (BACKUP_DAILY_AT). Restituisce la funzione per fermarlo. */
export function scheduleDailyBackup(
  config: Config,
  log: { info: (o: object, m: string) => void; error: (o: object, m: string) => void },
): () => void {
  const at = config.backupDailyAt;
  if (!at) return () => undefined;
  let timer: NodeJS.Timeout;
  const plan = () => {
    const next = nextDailyRun(at);
    timer = setTimeout(async () => {
      try {
        const r = await createBackup(config);
        log.info({ file: r.file, bytes: r.bytes, removed: r.removed }, 'Backup completato');
      } catch (err) {
        log.error({ err }, 'Backup non riuscito');
      }
      plan();
    }, next.getTime() - Date.now());
    timer.unref();
  };
  plan();
  log.info({ at, dir: config.backupDir }, 'Backup giornaliero attivo');
  return () => clearTimeout(timer);
}
