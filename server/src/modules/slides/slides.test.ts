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
let imageId: number;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
  imageId = (
    await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }])
  ).json()[0].id;
});
afterEach(() => t.close());

const names = (res: { json(): { items: { name: string }[] } }) =>
  res.json().items.map((s) => s.name);

async function createSlide(name: string, extra: Record<string, unknown> = {}) {
  const res = await editor.post('/api/slides', {
    name,
    type: 'image',
    config: { mediaId: imageId },
    ...extra,
  });
  expect(res.statusCode).toBe(201);
  return res.json();
}

describe('creazione e modifica', () => {
  it('crea una slide immagine con tag nuovi ed esistenti e thumbnail del media', async () => {
    const promo = (await editor.post('/api/tags', { name: 'Promo' })).json();
    const s = await createSlide('Natale', { tagIds: [promo.id], newTags: ['Vetrina'] });
    expect(s.tags.map((x: { name: string }) => x.name)).toEqual(['Promo', 'Vetrina']);
    expect(s.thumbUrl).toMatch(/^\/thumbs\//);
    expect(s.media).toHaveLength(1);
    expect(s.config).toMatchObject({ mediaId: imageId, fit: 'cover' });
  });

  it('valida il tipo del media e gli URL dei frame', async () => {
    const wrong = await editor.post('/api/slides', {
      name: 'V',
      type: 'video',
      config: { mediaId: imageId },
    });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.details).toHaveProperty(['config.mediaId']);

    const js = await editor.post('/api/slides', {
      name: 'F',
      type: 'frame',
      config: { url: 'javascript:alert(1)' },
    });
    expect(js.statusCode).toBe(400);

    const ok = await editor.post('/api/slides', {
      name: 'Meteo',
      type: 'frame',
      config: { url: 'https://example.com/meteo', transparent: true },
    });
    expect(ok.json()).toMatchObject({ type: 'frame', thumbUrl: null, media: [] });
  });

  it('aggiorna contenuto e tag, e restituisce i dati per il renderer', async () => {
    const s = await createSlide('A', { newTags: ['X'] });
    const res = await editor.put(`/api/slides/${s.id}`, {
      name: 'B',
      type: 'image',
      config: { mediaId: imageId, fit: 'contain', background: '#ffffff' },
      newTags: ['Y'],
      defaultDurationMs: 7000,
    });
    expect(res.json()).toMatchObject({ name: 'B', defaultDurationMs: 7000, tags: [{ name: 'Y' }] });

    const rd = (await editor.get(`/api/slides/${s.id}/render-data`)).json();
    expect(rd.slide).toMatchObject({ type: 'image', config: { fit: 'contain' } });
    expect(rd.media[imageId]).toMatchObject({
      kind: 'image',
      url: expect.stringMatching(/^\/media\//),
    });
  });
});

describe('lista e filtri', () => {
  beforeEach(async () => {
    await createSlide('Listino p. 1', { newTags: ['Listino', 'Bar'] });
    await createSlide('Listino p. 2', { newTags: ['Listino'] });
    await createSlide('Benvenuti', { newTags: ['Bar'] });
    await createSlide('Senza tag');
  });

  const tagId = async (name: string) =>
    (await editor.get(`/api/tags/suggest?q=${name}`))
      .json()
      .find((x: { name: string }) => x.name === name).id;

  it('filtra per tag in modalità "almeno uno" e "tutti"', async () => {
    const listino = await tagId('Listino');
    const bar = await tagId('Bar');
    const any = await editor.get(`/api/slides?tags=${listino},${bar}&sort=name&order=asc`);
    expect(names(any)).toEqual(['Benvenuti', 'Listino p. 1', 'Listino p. 2']);
    const all = await editor.get(`/api/slides?tags=${listino},${bar}&tagMode=all`);
    expect(names(all)).toEqual(['Listino p. 1']);
  });

  it('filtra le slide senza tag e cerca anche nei nomi dei tag', async () => {
    expect(names(await editor.get('/api/slides?untagged=true'))).toEqual(['Senza tag']);
    expect(names(await editor.get('/api/slides?q=bar&sort=name&order=asc'))).toEqual([
      'Benvenuti',
      'Listino p. 1',
    ]);
  });

  it('rinominare un tag aggiorna la ricerca delle slide', async () => {
    const bar = await tagId('Bar');
    await editor.patch(`/api/tags/${bar}`, { name: 'Caffetteria' });
    expect((await editor.get('/api/slides?q=caffetteria')).json().total).toBe(2);
    expect((await editor.get('/api/slides?q=bar')).json().total).toBe(0);
  });
});

describe('azioni bulk', () => {
  it('aggiunge e toglie tag su tutti i risultati di un filtro', async () => {
    await createSlide('A', { newTags: ['Listino'] });
    await createSlide('B', { newTags: ['Listino'] });
    await createSlide('C');
    const listino = (await editor.get('/api/tags/suggest?q=listino')).json()[0].id;

    const add = await editor.post('/api/slides/bulk', {
      selection: { filter: { tags: String(listino) } },
      action: { type: 'addTags', newTags: ['Estate 2026'] },
    });
    expect(add.json()).toEqual({ affected: 2, skipped: [] });
    expect((await editor.get('/api/slides?q=estate')).json().total).toBe(2);

    const estate = (await editor.get('/api/tags/suggest?q=estate')).json()[0].id;
    await editor.post('/api/slides/bulk', {
      selection: { filter: { tags: String(estate) } },
      action: { type: 'removeTags', tagIds: [estate] },
    });
    expect((await editor.get(`/api/slides?tags=${estate}`)).json().total).toBe(0);
  });

  it('cambia la visualizzazione saltando i frame', async () => {
    const img = await createSlide('Img');
    const frame = (
      await editor.post('/api/slides', {
        name: 'Web',
        type: 'frame',
        config: { url: 'https://example.com' },
      })
    ).json();
    const res = await editor.post('/api/slides/bulk', {
      selection: { ids: [img.id, frame.id] },
      action: { type: 'setDisplay', fit: 'contain', background: '#ffffff' },
    });
    expect(res.json().affected).toBe(1);
    expect(res.json().skipped).toEqual([{ id: frame.id, reason: expect.stringContaining('Web') }]);
    expect((await editor.get(`/api/slides/${img.id}`)).json().config).toMatchObject({
      fit: 'contain',
      background: '#ffffff',
    });
  });

  it('duplica con i tag, imposta la durata ed elimina', async () => {
    const s = await createSlide('Orig', { newTags: ['T'] });
    await editor.post('/api/slides/bulk', {
      selection: { ids: [s.id] },
      action: { type: 'duplicate' },
    });
    const list = (await editor.get('/api/slides?sort=name&order=asc')).json().items;
    expect(list.map((x: { name: string }) => x.name)).toEqual(['Orig', 'Orig (copia)']);
    expect(list[1].tags).toEqual([expect.objectContaining({ name: 'T' })]);

    await editor.post('/api/slides/bulk', {
      selection: { filter: {} },
      action: { type: 'setDefaultDuration', durationMs: 15_000 },
    });
    expect((await editor.get(`/api/slides/${s.id}`)).json().defaultDurationMs).toBe(15_000);

    const del = await editor.post('/api/slides/bulk', {
      selection: { filter: {}, excludeIds: [s.id] },
      action: { type: 'delete' },
    });
    expect(del.json().affected).toBe(1);
    expect((await editor.get('/api/slides')).json().total).toBe(1);
  });
});

describe('tag', () => {
  it('nomi unici senza distinzione di maiuscole, unione ed eliminazione', async () => {
    const a = (await editor.post('/api/tags', { name: 'Promo' })).json();
    expect((await editor.post('/api/tags', { name: 'PROMO' })).statusCode).toBe(409);
    const b = (await editor.post('/api/tags', { name: 'Promozioni' })).json();
    await createSlide('S1', { tagIds: [a.id] });
    await createSlide('S2', { tagIds: [a.id, b.id] });

    await editor.post(`/api/tags/${a.id}/merge`, { intoTagId: b.id });
    const list = (await editor.get('/api/tags?sort=slideCount&order=desc')).json();
    expect(list.items).toEqual([expect.objectContaining({ name: 'Promozioni', slideCount: 2 })]);

    await editor.delete(`/api/tags/${b.id}`);
    expect((await editor.get('/api/slides?untagged=true')).json().total).toBe(2);
  });
});
