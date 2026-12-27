import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.js';
import { createTestApp, createUser, makePng, TestClient, type TestApp } from '../test/helpers.js';
import { createBackup, nextDailyRun, pruneBackups, restoreBackup } from './backup.js';

let t: TestApp;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  const editor = new TestClient(t.app);
  await editor.login('editor@example.com');
  await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }]);
});
afterEach(() => t.close());

describe('backup', () => {
  it("archivia database, media e miniature e si ripristina in un'altra cartella", async () => {
    // In tests the database is in memory: write it where the backup looks for it.
    await t.db.$client.backup(t.ctx.config.databasePath);
    const r = await createBackup(t.ctx.config, { now: new Date('2026-11-16T03:30:00Z') });
    expect(path.basename(r.file)).toBe('lookatme-2026-11-16T03-30-00.tar.gz');
    const list = execFileSync('tar', ['-tzf', r.file], { encoding: 'utf8' });
    expect(list).toContain('database.sqlite');
    expect(list).toMatch(/media\/.+\.png/);
    expect(list).toMatch(/thumbs\/.+\.webp/);

    const other = loadConfig({
      NODE_ENV: 'test',
      DATA_DIR: mkdtempSync(path.join(tmpdir(), 'lam-restore-')),
    });
    mkdirSync(other.dataDir, { recursive: true });
    writeFileSync(other.databasePath, 'vecchio');
    const { kept } = await restoreBackup(other, r.file);
    expect(existsSync(kept)).toBe(true);
    const db = new Database(other.databasePath, { readonly: true });
    const n = (db.prepare('SELECT count(*) AS n FROM users').get() as { n: number }).n;
    db.close();
    expect(n).toBe(1);
    expect(readdirSync(path.join(other.dataDir, 'media')).length).toBeGreaterThan(0);
    expect(existsSync(path.join(other.dataDir, 'backup.json'))).toBe(false);
  });

  it('rifiuta archivi che non sono backup', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lam-bad-'));
    writeFileSync(path.join(dir, 'x.txt'), 'x');
    const bad = path.join(dir, 'bad.tar.gz');
    execFileSync('tar', ['-czf', bad, '-C', dir, 'x.txt']);
    await expect(restoreBackup(t.ctx.config, bad)).rejects.toThrow(/not a LookAtMe-DS backup/);
  });

  it('conserva solo gli ultimi archivi', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'lam-keep-'));
    for (const d of ['01', '02', '03', '04']) {
      writeFileSync(path.join(dir, `lookatme-2026-11-${d}T03-00-00.tar.gz`), '');
    }
    writeFileSync(path.join(dir, 'altro.tar.gz'), '');
    expect(await pruneBackups(dir, 2)).toEqual([
      'lookatme-2026-11-01T03-00-00.tar.gz',
      'lookatme-2026-11-02T03-00-00.tar.gz',
    ]);
    expect(readdirSync(dir).sort()).toEqual([
      'altro.tar.gz',
      'lookatme-2026-11-03T03-00-00.tar.gz',
      'lookatme-2026-11-04T03-00-00.tar.gz',
    ]);
  });

  it('pianifica il backup giornaliero', () => {
    const from = new Date(2026, 10, 16, 3, 45);
    expect(nextDailyRun('03:30', from)).toEqual(new Date(2026, 10, 17, 3, 30));
    expect(nextDailyRun('04:00', from)).toEqual(new Date(2026, 10, 16, 4, 0));
  });
});
