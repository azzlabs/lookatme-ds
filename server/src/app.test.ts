import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase, runMigrations, type Db } from './db/index.js';
import { seed } from './db/seed.js';
import { AppError } from './lib/errors.js';

let app: FastifyInstance;
let db: Db;
let distDir: string;

beforeAll(async () => {
  distDir = mkdtempSync(path.join(tmpdir(), 'lam-client-'));
  writeFileSync(path.join(distDir, 'index.html'), '<title>admin</title>');
  writeFileSync(path.join(distDir, 'play.html'), '<title>player</title>');
  mkdirSync(path.join(distDir, 'assets'));
  writeFileSync(path.join(distDir, 'assets', 'app.js'), 'console.log(1)');

  const config = { ...loadConfig({ NODE_ENV: 'test' }), clientDistDir: distDir };
  db = openDatabase(':memory:');
  runMigrations(db);
  seed(db);
  ({ app } = await buildApp({ config, db }));

  app.post('/api/test/echo', () => ({ ok: true }));
  app.get('/api/test/app-error', () => {
    throw new AppError('IN_USE', 'errors.slides.inUse', { usedBy: [1] });
  });
  app.get<{ Querystring: { n: string } }>('/api/test/validation', {
    schema: {
      querystring: {
        type: 'object',
        required: ['n'],
        properties: { n: { type: 'integer' } },
      },
    },
    handler: () => ({ ok: true }),
  });
  app.get('/api/test/crash', () => {
    throw new Error('boom');
  });
});

afterAll(async () => {
  await app.close();
  db.$client.close();
  rmSync(distDir, { recursive: true, force: true });
});

describe('GET /api/health', () => {
  it('risponde ok', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/health' });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ status: 'ok', database: 'ok' });
  });
});

describe('protezione CSRF', () => {
  it("rifiuta le richieste di modifica senza l'header X-Requested-With", async () => {
    const res = await app.inject({ method: 'POST', url: '/api/test/echo', payload: {} });
    expect(res.statusCode).toBe(403);
  });

  it("accetta le richieste con l'header", async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/api/test/echo',
      payload: {},
      headers: { 'x-requested-with': 'lookatme' },
    });
    expect(res.statusCode).toBe(200);
  });
});

describe('formato degli errori', () => {
  it('AppError → codice e dettagli', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/test/app-error' });
    expect(res.statusCode).toBe(409);
    expect(res.json()).toEqual({
      error: {
        code: 'IN_USE',
        message: 'The slide is used in channels or compositions',
        details: { usedBy: [1] },
      },
    });
  });

  it('messages follow Accept-Language when there is no user', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/test/app-error',
      headers: { 'accept-language': 'it-IT,it;q=0.9,en;q=0.8' },
    });
    expect(res.json().error.message).toBe('La slide è usata in canali o composizioni');
    const missing = await app.inject({
      method: 'GET',
      url: '/api/nope',
      headers: { 'accept-language': 'it' },
    });
    expect(missing.json().error.message).toBe('Endpoint non trovato: GET /api/nope');
  });

  it('validazione → 400 VALIDATION_ERROR', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/test/validation' });
    expect(res.statusCode).toBe(400);
    expect(res.json().error.code).toBe('VALIDATION_ERROR');
  });

  it('errore imprevisto → 500 senza dettagli interni', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/test/crash' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
  });

  it('endpoint API inesistente → 404 JSON', async () => {
    const res = await app.inject({ method: 'GET', url: '/api/nope' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('NOT_FOUND');
  });
});

describe('client statico', () => {
  it('serve la dashboard sulla radice', async () => {
    const res = await app.inject({ method: 'GET', url: '/' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('admin');
  });

  it('serve la dashboard per le rotte SPA', async () => {
    const res = await app.inject({ method: 'GET', url: '/admin/slides?page=2' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('admin');
  });

  it('serve il player su /play/:key', async () => {
    const res = await app.inject({ method: 'GET', url: '/play/abc123' });
    expect(res.statusCode).toBe(200);
    expect(res.body).toContain('player');
  });

  it('serve gli asset', async () => {
    const res = await app.inject({ method: 'GET', url: '/assets/app.js' });
    expect(res.statusCode).toBe(200);
  });
});

describe('database', () => {
  it('registra la funzione normalize()', () => {
    const row = db.$client.prepare("SELECT normalize('Perché ÀRIA') AS v").get() as { v: string };
    expect(row.v).toBe('perche aria');
  });

  it('il seed non sovrascrive le impostazioni', () => {
    expect(seed(db)).toBe(0);
  });
});
