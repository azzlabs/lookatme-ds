import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  createTestApp,
  createUser,
  makePng,
  TestClient,
  type TestApp,
} from '../../test/helpers.js';

let t: TestApp;
let editor: TestClient;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
});
afterEach(() => t.close());

const SVG = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="10" height="20"><rect width="10" height="20" fill="red"/><script>alert(1)</script></svg>',
);

describe('upload', () => {
  it('salva il file, legge le dimensioni e crea la thumbnail', async () => {
    const res = await editor.upload('/api/media', [
      { filename: 'Foto Vacanze.png', content: await makePng(800, 600) },
    ]);
    expect(res.statusCode).toBe(201);
    const [m] = res.json();
    expect(m).toMatchObject({
      kind: 'image',
      mime: 'image/png',
      originalName: 'Foto Vacanze.png',
      width: 800,
      height: 600,
      duplicate: false,
    });
    expect(m.url).toMatch(/^\/media\/[0-9a-f-]{36}\.png$/);
    expect(existsSync(path.join(t.ctx.config.mediaDir, path.basename(m.url)))).toBe(true);

    const file = await t.app.inject({ method: 'GET', url: m.url });
    expect(file.statusCode).toBe(200);
    expect(file.headers['cache-control']).toContain('immutable');
    expect(file.headers['content-security-policy']).toContain('sandbox');

    const thumb = await t.app.inject({ method: 'GET', url: m.thumbUrl });
    expect(thumb.statusCode).toBe(200);
    expect(thumb.headers['content-type']).toBe('image/webp');
  });

  it('supporta le richieste Range (necessarie per i video)', async () => {
    const [m] = (
      await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }])
    ).json();
    const res = await t.app.inject({ method: 'GET', url: m.url, headers: { range: 'bytes=0-9' } });
    expect(res.statusCode).toBe(206);
    expect(res.rawPayload.length).toBe(10);
  });

  it("riconosce il tipo dal contenuto, non dall'estensione", async () => {
    const fake = await editor.upload('/api/media', [
      { filename: 'virus.png', content: Buffer.from('MZ questo non è un png') },
    ]);
    expect(fake.statusCode).toBe(400);
    const renamed = await editor.upload('/api/media', [
      { filename: 'senza-estensione', content: await makePng() },
    ]);
    expect(renamed.json()[0]).toMatchObject({ mime: 'image/png' });
  });

  it('accetta SVG e li serve con una CSP che blocca gli script', async () => {
    const [m] = (
      await editor.upload('/api/media', [{ filename: 'logo.svg', content: SVG }])
    ).json();
    expect(m).toMatchObject({ mime: 'image/svg+xml', width: 10, height: 20 });
    const file = await t.app.inject({ method: 'GET', url: m.url });
    expect(file.headers['content-security-policy']).toContain("default-src 'none'");
  });

  it('non salva due volte lo stesso file', async () => {
    const png = await makePng(10, 10);
    const [a] = (await editor.upload('/api/media', [{ filename: 'a.png', content: png }])).json();
    const [b] = (await editor.upload('/api/media', [{ filename: 'b.png', content: png }])).json();
    expect(b).toMatchObject({ id: a.id, duplicate: true });
  });

  it('i viewer non possono caricare', async () => {
    await createUser(t.db, { email: 'v@example.com', role: 'viewer' });
    const viewer = new TestClient(t.app);
    await viewer.login('v@example.com');
    const res = await viewer.upload('/api/media', [
      { filename: 'a.png', content: await makePng() },
    ]);
    expect(res.statusCode).toBe(403);
  });
});

describe('lista, modifica ed eliminazione', () => {
  it('filtra per tipo e ricerca, rinomina', async () => {
    await editor.upload('/api/media', [
      { filename: 'Città.png', content: await makePng(10, 10, '#ff0000') },
      { filename: 'Mare.png', content: await makePng(10, 10, '#00ff00') },
    ]);
    const found = (await editor.get('/api/media?q=citta&kind=image')).json();
    expect(found.items.map((m: { originalName: string }) => m.originalName)).toEqual(['Città.png']);

    const id = found.items[0].id;
    const renamed = await editor.patch(`/api/media/${id}`, { originalName: 'Roma.png' });
    expect(renamed.json().originalName).toBe('Roma.png');
    expect((await editor.get('/api/media?q=roma')).json().total).toBe(1);
  });

  it('non elimina un media usato da una slide', async () => {
    const [m] = (
      await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }])
    ).json();
    await editor.post('/api/slides', { name: 'S', type: 'image', config: { mediaId: m.id } });

    const res = await editor.delete(`/api/media/${m.id}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.usedBy).toEqual([{ id: expect.any(Number), name: 'S' }]);

    expect((await editor.get('/api/media?inUse=true')).json().total).toBe(1);
  });

  it('eliminazione in blocco saltando i media in uso e rimuovendo i file', async () => {
    const files = await Promise.all([1, 2, 3].map((i) => makePng(10 + i, 10)));
    const uploaded = (
      await editor.upload(
        '/api/media',
        files.map((content, i) => ({ filename: `${i}.png`, content })),
      )
    ).json();
    await editor.post('/api/slides', {
      name: 'S',
      type: 'image',
      config: { mediaId: uploaded[0].id },
    });

    const res = await editor.post('/api/media/bulk', {
      selection: { filter: { kind: 'image' } },
      action: { type: 'delete' },
    });
    expect(res.json().affected).toBe(2);
    expect(res.json().skipped).toHaveLength(1);
    expect(existsSync(path.join(t.ctx.config.mediaDir, path.basename(uploaded[1].url)))).toBe(
      false,
    );
  });
});
