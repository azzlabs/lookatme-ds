import type { Role } from '@lookatme/shared';
import type { FastifyInstance, InjectOptions } from 'fastify';
import { buildApp } from '../app.js';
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

export async function createTestApp(clientDistDir = '/nonexistent'): Promise<TestApp> {
  const config = { ...loadConfig({ NODE_ENV: 'test' }), clientDistDir };
  const db = openDatabase(':memory:');
  runMigrations(db);
  seed(db);
  const { app, ctx } = await buildApp({ config, db });
  return {
    app,
    db,
    ctx,
    async close() {
      await app.close();
      db.$client.close();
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

  async login(email: string, password = TEST_PASSWORD, remember = false) {
    const res = await this.post('/api/auth/login', { email, password, remember });
    if (res.statusCode !== 200) throw new Error(`Login fallito: ${res.statusCode} ${res.body}`);
    return res;
  }
}
