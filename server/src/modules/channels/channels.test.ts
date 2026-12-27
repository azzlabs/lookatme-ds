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
let slideIds: number[];

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
  slideIds = [];
  for (const [i, name] of ['A', 'B', 'C'].entries()) {
    const [m] = (
      await editor.upload('/api/media', [
        { filename: `${name}.png`, content: await makePng(10 + i, 10) },
      ])
    ).json();
    slideIds.push(
      (await editor.post('/api/slides', { name, type: 'image', config: { mediaId: m.id } })).json()
        .id,
    );
  }
});
afterEach(() => t.close());

const createChannel = async (name = 'Hall', slug = 'hall') => {
  const res = await editor.post('/api/channels', { name, slug, layout: 'slideshow' });
  expect(res.statusCode).toBe(201);
  return res.json();
};

describe('channels', () => {
  it('creates with the slideshow defaults and rejects duplicate slugs', async () => {
    const c = await createChannel();
    expect(c).toMatchObject({
      layout: 'slideshow',
      layoutOptions: { transition: 'fade' },
      items: [],
    });
    const dup = await editor.post('/api/channels', {
      name: 'Altro',
      slug: 'hall',
      layout: 'slideshow',
    });
    expect(dup.statusCode).toBe(409);
    expect(dup.json().error.details).toHaveProperty('slug');
  });

  it('saves the items in the given order, with durations and validity', async () => {
    const c = await createChannel();
    const res = await editor.put(`/api/channels/${c.id}/items`, {
      items: [
        { slideId: slideIds[2], durationMs: 5000 },
        { slideId: slideIds[0] },
        { slideId: slideIds[2], isEnabled: false, validFrom: 1000, validTo: 2000 },
      ],
    });
    expect(res.statusCode).toBe(200);
    const items = res.json().items;
    expect(items.map((i: { slide: { name: string } }) => i.slide.name)).toEqual(['C', 'A', 'C']);
    expect(items[0]).toMatchObject({ position: 0, durationMs: 5000, isEnabled: true });
    expect(items[2]).toMatchObject({ isEnabled: false, validFrom: 1000, validTo: 2000 });
    expect(res.json().itemCount).toBe(3);

    const bad = await editor.put(`/api/channels/${c.id}/items`, { items: [{ slideId: 999 }] });
    expect(bad.statusCode).toBe(400);
    const badRange = await editor.put(`/api/channels/${c.id}/items`, {
      items: [{ slideId: slideIds[0], validFrom: 2000, validTo: 1000 }],
    });
    expect(badRange.statusCode).toBe(400);
  });

  it('duplicates with the items and a free slug', async () => {
    const c = await createChannel();
    await editor.put(`/api/channels/${c.id}/items`, {
      items: slideIds.map((slideId) => ({ slideId })),
    });
    const copy = (await editor.post(`/api/channels/${c.id}/duplicate`)).json();
    expect(copy).toMatchObject({ name: 'Hall (copy)', slug: 'hall-copy', itemCount: 3 });
  });

  it('list with search and item count', async () => {
    const c = await createChannel('Menù colazione', 'menu-colazione');
    await createChannel('Promo', 'promo');
    await editor.put(`/api/channels/${c.id}/items`, { items: [{ slideId: slideIds[0] }] });
    const res = (await editor.get('/api/channels?q=menu')).json();
    expect(res.items).toEqual([expect.objectContaining({ name: 'Menù colazione', itemCount: 1 })]);
  });
});

describe('slides in channels', () => {
  it("doesn't delete a used slide without force; with force removes it from the channels", async () => {
    const c = await createChannel();
    await editor.put(`/api/channels/${c.id}/items`, { items: [{ slideId: slideIds[0] }] });

    const detail = (await editor.get(`/api/slides/${slideIds[0]}`)).json();
    expect(detail.usedBy).toEqual([{ kind: 'channel', id: c.id, name: 'Hall', count: 1 }]);

    const blocked = await editor.delete(`/api/slides/${slideIds[0]}`);
    expect(blocked.statusCode).toBe(409);
    expect(blocked.json().error.code).toBe('IN_USE');

    expect((await editor.delete(`/api/slides/${slideIds[0]}?force=true`)).statusCode).toBe(204);
    expect((await editor.get(`/api/channels/${c.id}`)).json().itemCount).toBe(0);
  });

  it('bulk actions: add at the start and at the end, remove, delete skipping the used ones', async () => {
    const c = await createChannel();
    await editor.put(`/api/channels/${c.id}/items`, { items: [{ slideId: slideIds[1] }] });

    await editor.post('/api/slides/bulk', {
      selection: { ids: [slideIds[2]] },
      action: { type: 'addToChannel', channelId: c.id, position: 'end', durationMs: 4000 },
    });
    await editor.post('/api/slides/bulk', {
      selection: { ids: [slideIds[0]] },
      action: { type: 'addToChannel', channelId: c.id, position: 'start' },
    });
    let items = (await editor.get(`/api/channels/${c.id}`)).json().items;
    expect(items.map((i: { slide: { name: string } }) => i.slide.name)).toEqual(['A', 'B', 'C']);
    expect(items[2].durationMs).toBe(4000);

    expect((await editor.get(`/api/slides?channelId=${c.id}`)).json().total).toBe(3);

    await editor.post('/api/slides/bulk', {
      selection: { ids: [slideIds[1]] },
      action: { type: 'removeFromChannel', channelId: c.id },
    });
    items = (await editor.get(`/api/channels/${c.id}`)).json().items;
    expect(items.map((i: { slide: { name: string } }) => i.slide.name)).toEqual(['A', 'C']);
    expect(
      (await editor.get('/api/slides?unused=true'))
        .json()
        .items.map((s: { name: string }) => s.name),
    ).toEqual(['B']);

    const del = (
      await editor.post('/api/slides/bulk', {
        selection: { filter: {} },
        action: { type: 'delete' },
      })
    ).json();
    expect(del.affected).toBe(1);
    expect(del.skipped).toHaveLength(2);
  });
});

describe('scroll and grid layouts', () => {
  it('saves the options with defaults and rejects those of another layout', async () => {
    const res = await editor.post('/api/channels', {
      name: 'Tabellone',
      slug: 'tabellone',
      layout: 'scroll',
      layoutOptions: { direction: 'left', speed: 120 },
    });
    expect(res.statusCode).toBe(201);
    expect(res.json().layoutOptions).toEqual({
      direction: 'left',
      speed: 120,
      gap: 0,
      itemSize: 'fit',
      itemSizePx: 540,
      pauseOnEachMs: 0,
    });

    const grid = await editor.put(`/api/channels/${res.json().id}`, {
      name: 'Tabellone',
      slug: 'tabellone',
      layout: 'grid',
      layoutOptions: { columns: 3, overflow: 'rotate-cells' },
    });
    expect(grid.statusCode).toBe(200);
    expect(grid.json()).toMatchObject({
      layout: 'grid',
      layoutOptions: { columns: 3, rows: 2, overflow: 'rotate-cells', fit: 'cover' },
    });

    const bad = await editor.put(`/api/channels/${res.json().id}`, {
      name: 'Tabellone',
      slug: 'tabellone',
      layout: 'grid',
      layoutOptions: { columns: 9 },
    });
    expect(bad.statusCode).toBe(400);
    expect(bad.json().error.details).toHaveProperty(['layoutOptions.columns']);
  });
});
