import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { DEFAULT_CLIENT_DIST_DIR, SERVER_ROOT } from './lib/paths.js';

const booleanFromEnv = z
  .enum(['true', 'false', '1', '0'])
  .transform((v) => v === 'true' || v === '1');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATA_DIR: z.string().default('./data'),
  SESSION_SECRET: z.string().min(32).optional(),
  PUBLIC_URL: z.url().optional(),
  MAX_UPLOAD_MB: z.coerce.number().int().positive().default(500),
  IMPORT_MAX_PDF_PAGES: z.coerce.number().int().positive().default(300),
  IMPORT_MAX_FILES: z.coerce.number().int().positive().default(500),
  TRUST_PROXY: booleanFromEnv.default(false),
  COOKIE_SECURE: booleanFromEnv.optional(),
  OUTBOUND_ALLOW_PRIVATE: booleanFromEnv.default(false),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CLIENT_DIST_DIR: z.string().optional(),
  BACKUP_DIR: z.string().optional(),
  BACKUP_KEEP: z.coerce.number().int().min(0).max(1000).default(7),
  BACKUP_DAILY_AT: z
    .string()
    .regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Formato HH:MM')
    .optional(),
});

export interface Config {
  env: 'development' | 'production' | 'test';
  port: number;
  host: string;
  dataDir: string;
  databasePath: string;
  /** Sottocartelle di dataDir. */
  mediaDir: string;
  thumbsDir: string;
  importsDir: string;
  tmpDir: string;
  sessionSecret: string | undefined;
  publicUrl: string | undefined;
  maxUploadBytes: number;
  importMaxPdfPages: number;
  importMaxFiles: number;
  trustProxy: boolean;
  /** Cookie di sessione con attributo Secure (solo HTTPS). */
  cookieSecure: boolean;
  /** Permette ai widget e alla verifica dei frame di contattare indirizzi di rete privati. */
  outboundAllowPrivate: boolean;
  logLevel: string;
  clientDistDir: string;
  /** Cartella degli archivi di backup. */
  backupDir: string;
  /** Archivi da conservare (0 = tutti). */
  backupKeep: number;
  /** Backup automatico giornaliero alle HH:MM (ora del server), se impostato. */
  backupDailyAt: string | undefined;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  // Variabile vuota = non impostata (es. `PUBLIC_URL=` in .env o nel docker-compose).
  const defined = Object.fromEntries(Object.entries(env).filter(([, v]) => v !== ''));
  const parsed = envSchema.safeParse(defined);
  if (!parsed.success) {
    const problems = parsed.error.issues
      .map((i) => `  - ${i.path.join('.')}: ${i.message}`)
      .join('\n');
    throw new Error(`Configurazione non valida:\n${problems}`);
  }
  const e = parsed.data;

  if (e.NODE_ENV === 'production' && !e.SESSION_SECRET) {
    throw new Error('SESSION_SECRET è obbligatoria in produzione (almeno 32 caratteri).');
  }

  const dataDir = path.resolve(SERVER_ROOT, e.DATA_DIR);
  return {
    env: e.NODE_ENV,
    port: e.PORT,
    host: e.HOST,
    dataDir,
    databasePath: path.join(dataDir, 'database.sqlite'),
    mediaDir: path.join(dataDir, 'media'),
    thumbsDir: path.join(dataDir, 'thumbs'),
    importsDir: path.join(dataDir, 'imports'),
    tmpDir: path.join(dataDir, 'tmp'),
    sessionSecret: e.SESSION_SECRET,
    publicUrl: e.PUBLIC_URL,
    maxUploadBytes: e.MAX_UPLOAD_MB * 1024 * 1024,
    importMaxPdfPages: e.IMPORT_MAX_PDF_PAGES,
    importMaxFiles: e.IMPORT_MAX_FILES,
    trustProxy: e.TRUST_PROXY,
    // Default: Secure solo se l'installazione è servita in HTTPS. In LAN via HTTP
    // un cookie Secure verrebbe scartato dal browser e il login non funzionerebbe.
    cookieSecure: e.COOKIE_SECURE ?? e.PUBLIC_URL?.startsWith('https://') ?? false,
    outboundAllowPrivate: e.OUTBOUND_ALLOW_PRIVATE,
    logLevel: e.LOG_LEVEL,
    backupDir: e.BACKUP_DIR
      ? path.resolve(SERVER_ROOT, e.BACKUP_DIR)
      : path.join(dataDir, 'backups'),
    backupKeep: e.BACKUP_KEEP,
    backupDailyAt: e.BACKUP_DAILY_AT,
    clientDistDir: e.CLIENT_DIST_DIR
      ? path.resolve(SERVER_ROOT, e.CLIENT_DIST_DIR)
      : DEFAULT_CLIENT_DIST_DIR,
  };
}

/** Carica `server/.env` se presente (senza dipendenze esterne). */
export function loadEnvFile(): void {
  const file = path.join(SERVER_ROOT, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}

/** Crea le cartelle dei dati se mancano. */
export function ensureDataDirs(config: Config): void {
  for (const dir of [
    config.dataDir,
    config.mediaDir,
    config.thumbsDir,
    config.importsDir,
    config.tmpDir,
  ]) {
    mkdirSync(dir, { recursive: true });
  }
}
