import { existsSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { importDir } from './service.js';
import {
  createTestApp,
  createUser,
  makePdf,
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

async function createImport(
  kind: 'pdf' | 'images',
  name: string,
  options: Record<string, unknown> = {},
) {
  const res = await editor.post('/api/imports', {
    kind,
    name,
    options: { tagName: name, ...options },
  });
  expect(res.statusCode).toBe(201);
  return res.json();
}

async function finish(id: number) {
  await t.ctx.importRunner.idle();
  return (await editor.get(`/api/imports/${id}`)).json();
}

describe('importazione di immagini', () => {
  it('crea una slide per immagine, in ordine naturale, con il tag', async () => {
    const imp = await createImport('images', 'Vetrina', { durationMs: 8000, fit: 'contain' });
    const pngs = await Promise.all([1, 2, 3].map((i) => makePng(20 * i, 20)));
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'img10.png', content: pngs[0]! },
      { filename: 'img2.png', content: pngs[1]! },
    ]);
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'img1.png', content: pngs[2]! },
    ]);
    const started = await editor.post(`/api/imports/${imp.id}/start`);
    expect(started.json()).toMatchObject({ status: 'queued', totalItems: 3 });

    const done = await finish(imp.id);
    expect(done).toMatchObject({
      status: 'completed',
      processedItems: 3,
      failedItems: 0,
      slideCount: 3,
    });
    expect(existsSync(importDir(t.ctx.config, imp.id))).toBe(false);

    const slides = (
      await editor.get(`/api/slides?importId=${imp.id}&sort=createdAt&order=asc`)
    ).json();
    expect(slides.items.map((s: { name: string }) => s.name)).toEqual(['img1', 'img2', 'img10']);
    expect(slides.items[0]).toMatchObject({
      defaultDurationMs: 8000,
      config: { fit: 'contain' },
      tags: [expect.objectContaining({ name: 'Vetrina' })],
    });
  });

  it("rispetta l'ordine scelto e rifiuta i file che non sono immagini", async () => {
    const imp = await createImport('images', 'Ordine');
    const bad = await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'doc.pdf', content: await makePdf([[100, 100]]) },
    ]);
    expect(bad.statusCode).toBe(400);
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'a.png', content: await makePng(11, 11) },
      { filename: 'b.png', content: await makePng(12, 12) },
    ]);
    await editor.post(`/api/imports/${imp.id}/start`, { order: ['b.png', 'a.png'] });
    await finish(imp.id);
    const slides = (
      await editor.get(`/api/slides?importId=${imp.id}&sort=createdAt&order=asc`)
    ).json();
    expect(slides.items.map((s: { name: string }) => s.name)).toEqual(['b', 'a']);
  });
});

describe('importazione PDF', () => {
  it('converte le pagine scelte in slide immagine adattate al riquadro', async () => {
    const imp = await createImport('pdf', 'Listino', {
      slideNamePattern: '{name} — p. {page}',
      pdf: { pages: '1, 3' },
    });
    const pdf = await makePdf([
      [842, 595],
      [595, 842],
      [595, 842],
    ]);
    const up = await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'listino.pdf', content: pdf },
    ]);
    expect(up.statusCode).toBe(201);
    await editor.post(`/api/imports/${imp.id}/start`);

    const done = await finish(imp.id);
    expect(done).toMatchObject({ status: 'completed', totalItems: 2, processedItems: 2 });

    const slides = (
      await editor.get(`/api/slides?importId=${imp.id}&sort=createdAt&order=asc`)
    ).json();
    expect(slides.items.map((s: { name: string }) => s.name)).toEqual([
      'Listino — p. 1',
      'Listino — p. 3',
    ]);

    const media = (
      await editor.get(`/api/media?importId=${imp.id}&sort=createdAt&order=asc`)
    ).json();
    // A4 landscape page → width 1527/1528; portrait → height 1080.
    expect(media.items[0]).toMatchObject({ mime: 'image/webp', height: 1080 });
    expect(media.items[0].width).toBeGreaterThan(1500);
    expect(media.items[1]).toMatchObject({ height: 1080 });
    expect(media.items[1].width).toBeLessThan(800);
  }, 30_000);

  it('fallisce con un messaggio chiaro se il PDF è danneggiato o le pagine non esistono', async () => {
    const imp = await createImport('pdf', 'Rotto', { pdf: { pages: '5-6' } });
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'x.pdf', content: await makePdf([[100, 100]]) },
    ]);
    await editor.post(`/api/imports/${imp.id}/start`);
    const done = await finish(imp.id);
    expect(done.status).toBe('failed');
    expect(done.errors[0]).toMatchObject({
      message: 'imports.errors.noValidPages',
      params: { count: 1 },
    });
  }, 30_000);

  it('accetta un solo file PDF', async () => {
    const imp = await createImport('pdf', 'Due');
    const notPdf = await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'a.pdf', content: await makePng() },
    ]);
    expect(notPdf.statusCode).toBe(400);
  });
});

describe('annullamento ed eliminazione', () => {
  it('annulla durante il caricamento', async () => {
    const imp = await createImport('images', 'Annullata');
    const res = await editor.post(`/api/imports/${imp.id}/cancel`);
    expect(res.json().status).toBe('cancelled');
    expect((await editor.post(`/api/imports/${imp.id}/start`)).statusCode).toBe(409);
  });

  it("elimina l'importazione con slide e media creati", async () => {
    const imp = await createImport('images', 'Da eliminare');
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'a.png', content: await makePng(33, 33) },
    ]);
    await editor.post(`/api/imports/${imp.id}/start`);
    await finish(imp.id);

    expect((await editor.delete(`/api/imports/${imp.id}?deleteContent=true`)).statusCode).toBe(204);
    expect((await editor.get('/api/slides')).json().total).toBe(0);
    expect((await editor.get('/api/media')).json().total).toBe(0);
    // The tag stays: other slides may need it.
    expect((await editor.get('/api/tags')).json().total).toBe(1);
  });
});

describe('ripresa dopo un riavvio', () => {
  it("riprende un'importazione rimasta in coda", async () => {
    const imp = await createImport('images', 'Ripresa');
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'a.png', content: await makePng(44, 44) },
    ]);
    // Simulates a restart: start without queueing, then resumePending().
    await t.ctx.importRunner.stop();
    await editor.post(`/api/imports/${imp.id}/start`);
    expect((await editor.get(`/api/imports/${imp.id}`)).json().status).toBe('queued');

    // New runner, as at server startup.
    const { ImportRunner } = await import('./runner.js');
    const runner = new ImportRunner({
      db: t.db,
      config: t.ctx.config,
      realtime: t.ctx.realtime,
      log: t.app.log,
    });
    runner.resumePending();
    await runner.idle();
    expect((await editor.get(`/api/imports/${imp.id}`)).json().status).toBe('completed');
  });
});

describe('aggiunta al canale', () => {
  it("aggiunge le slide in cima al canale nell'ordine dell'importazione", async () => {
    const [m] = (
      await editor.upload('/api/media', [{ filename: 'x.png', content: await makePng(5, 5) }])
    ).json();
    const existing = (
      await editor.post('/api/slides', {
        name: 'Esistente',
        type: 'image',
        config: { mediaId: m.id },
      })
    ).json();
    const channel = (
      await editor.post('/api/channels', { name: 'Hall', slug: 'hall', layout: 'slideshow' })
    ).json();
    await editor.put(`/api/channels/${channel.id}/items`, { items: [{ slideId: existing.id }] });

    const imp = await createImport('images', 'In cima', {
      channelId: channel.id,
      channelPosition: 'start',
    });
    await editor.upload(`/api/imports/${imp.id}/files`, [
      { filename: 'b.png', content: await makePng(21, 21) },
      { filename: 'a.png', content: await makePng(22, 22) },
    ]);
    await editor.post(`/api/imports/${imp.id}/start`);
    await finish(imp.id);

    const items = (await editor.get(`/api/channels/${channel.id}`)).json().items;
    expect(items.map((i: { slide: { name: string } }) => i.slide.name)).toEqual([
      'a',
      'b',
      'Esistente',
    ]);
  });
});
