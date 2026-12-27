import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Root folder of the server package (the one with package.json).
 * Works both when running the sources (src/...) and the bundle (dist/...).
 */
function findPackageRoot(start: string): string {
  let dir = start;
  while (!existsSync(path.join(dir, 'package.json'))) {
    const parent = path.dirname(dir);
    if (parent === dir) throw new Error(`package.json non trovato a partire da ${start}`);
    dir = parent;
  }
  return dir;
}

export const SERVER_ROOT = findPackageRoot(import.meta.dirname);
export const MIGRATIONS_DIR = path.join(SERVER_ROOT, 'drizzle');
export const DEFAULT_CLIENT_DIST_DIR = path.join(SERVER_ROOT, '..', 'client', 'dist');
