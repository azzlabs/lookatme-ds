import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { Role } from '@lookatme/shared';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../app.js';
import type { PlayerHubOptions } from '../realtime/playerHub.js';
import type { Fetcher } from '../lib/outbound.js';
import { loadConfig } from '../config.js';
import type { AppContext } from '../context.js';
import { openDatabase, runMigrations, type Db } from '../db/index.js';
import { seed } from '../db/seed.js';
import { users } from '../db/schema.js';
import { hashPassword } from '../lib/password.js';
import { userSearchText } from '../modules/users/service.js';

export interface TestApp {
  app: FastifyInstance;
  db: Db;
  ctx: AppContext;
  close(): Promise<void>;
}

export async function createTestApp(
  clientDistDir = '/nonexistent',
  playerHub?: PlayerHubOptions,
  fetcher?: Fetcher,
): Promise<TestApp> {
  const dataDir = mkdtempSync(path.join(tmpdir(), 'lam-test-'));
  const config = { ...loadConfig({ NODE_ENV: 'test', DATA_DIR: dataDir }), clientDistDir };
  const db = openDatabase(':memory:');
  runMigrations(db);
  seed(db);
  // Nei test nessuna richiesta esce in rete: senza un fetcher esplicito tutto risponde 404.
  const offline: Fetcher = async (url) => ({ status: 404, url, headers: new Headers(), body: '' });
  const { app, ctx } = await buildApp({ config, db, playerHub, fetcher: fetcher ?? offline });
  return {
    app,
    db,
    ctx,
    async close() {
      await app.close();
      db.$client.close();
      rmSync(dataDir, { recursive: true, force: true });
    },
  };
}

export const TEST_PASSWORD = 'password-di-prova-123';

export async function createUser(
  db: Db,
  {
    email,
    role = 'editor',
    name = 'Utente',
    isActive = true,
    mustChangePassword = false,
  }: {
    email: string;
    role?: Role;
    name?: string;
    isActive?: boolean;
    mustChangePassword?: boolean;
  },
  password = TEST_PASSWORD,
) {
  return db
    .insert(users)
    .values({
      email,
      name,
      role,
      isActive,
      mustChangePassword,
      passwordHash: await hashPassword(password),
      searchText: userSearchText(name, email),
    })
    .returning()
    .get();
}

type Method = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';

/** Client di test che conserva il cookie di sessione e aggiunge l'header anti-CSRF. */
export class TestClient {
  cookie: string | undefined;

  constructor(private readonly app: FastifyInstance) {}

  async request(method: Method, url: string, body?: unknown) {
    const opts: InjectOptions = {
      method,
      url,
      headers: {
        'x-requested-with': 'lookatme',
        ...(this.cookie ? { cookie: this.cookie } : {}),
      },
      ...(body !== undefined ? { payload: body as InjectOptions['payload'] } : {}),
    };
    const res = await this.app.inject(opts);
    const setCookie = res.cookies.find((c) => c.name === 'lam_sid');
    if (setCookie) {
      this.cookie = setCookie.value ? `lam_sid=${setCookie.value}` : undefined;
    }
    return res;
  }

  get = (url: string) => this.request('GET', url);
  post = (url: string, body?: unknown) => this.request('POST', url, body ?? {});
  put = (url: string, body?: unknown) => this.request('PUT', url, body ?? {});
  patch = (url: string, body?: unknown) => this.request('PATCH', url, body ?? {});
  delete = (url: string) => this.request('DELETE', url);

  async upload(url: string, files: UploadFile[]) {
    const { payload, contentType } = multipart(files);
    const res = await this.app.inject({
      method: 'POST',
      url,
      payload,
      headers: {
        'content-type': contentType,
        'x-requested-with': 'lookatme',
        ...(this.cookie ? { cookie: this.cookie } : {}),
      },
    });
    return res;
  }

  async login(email: string, password = TEST_PASSWORD, remember = false) {
    const res = await this.post('/api/auth/login', { email, password, remember });
    if (res.statusCode !== 200) throw new Error(`Login fallito: ${res.statusCode} ${res.body}`);
    return res;
  }
}

export interface UploadFile {
  filename: string;
  content: Buffer;
  type?: string;
  field?: string;
}

/** Corpo multipart/form-data per i test di upload. */
export function multipart(files: UploadFile[]): { payload: Buffer; contentType: string } {
  const boundary = `----lam${Math.random().toString(16).slice(2)}`;
  const chunks: Buffer[] = [];
  for (const f of files) {
    chunks.push(
      Buffer.from(
        `--${boundary}\r\nContent-Disposition: form-data; name="${f.field ?? 'files'}"; filename="${f.filename}"\r\nContent-Type: ${f.type ?? 'application/octet-stream'}\r\n\r\n`,
      ),
      f.content,
      Buffer.from('\r\n'),
    );
  }
  chunks.push(Buffer.from(`--${boundary}--\r\n`));
  return {
    payload: Buffer.concat(chunks),
    contentType: `multipart/form-data; boundary=${boundary}`,
  };
}

/** PNG di prova generato al volo. */
export async function makePng(width = 64, height = 48, color = '#4e73df'): Promise<Buffer> {
  const sharp = (await import('sharp')).default;
  return sharp({ create: { width, height, channels: 3, background: color } })
    .png()
    .toBuffer();
}

/** PDF di prova con pagine delle dimensioni indicate (in punti). */
export async function makePdf(pages: [number, number][]): Promise<Buffer> {
  const { PDFDocument, StandardFonts } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  pages.forEach(([w, h], i) =>
    doc.addPage([w, h]).drawText(`Pagina ${i + 1}`, { x: 40, y: h - 80, size: 36, font }),
  );
  return Buffer.from(await doc.save());
}
