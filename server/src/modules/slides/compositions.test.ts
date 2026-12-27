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

let seq = 0;
const layer = (content: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
  id: `l${++seq}`,
  x: 10,
  y: 10,
  w: 50,
  h: 50,
  content,
  ...extra,
});
const slideLayer = (slideId: number) => layer({ type: 'slide', slideId });

async function composition(name: string, layers: unknown[], canvas: unknown = {}) {
  return editor.post('/api/slides', { name, type: 'composition', config: { canvas, layers } });
}
async function created(name: string, layers: unknown[], canvas: unknown = {}) {
  const res = await composition(name, layers, canvas);
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}
const update = (id: number, name: string, layers: unknown[]) =>
  editor.put(`/api/slides/${id}`, { name, type: 'composition', config: { layers } });

describe('compositions', () => {
  it('saves layers with defaults, sanitized text and media index', async () => {
    const c = await created(
      'Hall',
      [
        layer({ type: 'image', mediaId: imageId }),
        layer({ type: 'text', html: '<b>Benvenuti</b><img src=x onerror=alert(1)>' }),
        layer({ type: 'widget', widget: 'clock', props: {} }),
      ],
      { background: { color: '#112233', mediaId: imageId } },
    );
    expect(c.config.canvas).toMatchObject({ width: 1920, background: { color: '#112233' } });
    expect(c.config.layers[1].content.html).toBe('<b>Benvenuti</b>');
    expect(c.config.layers[2].content.props.format).toBe('HH:mm');
    expect(c.media.map((m: { id: number }) => m.id)).toEqual([imageId]);

    // The media is in use: it can't be deleted.
    expect((await editor.delete(`/api/media/${imageId}`)).statusCode).toBe(409);
  });

  it('points to the layer with the wrong media or an invalid widget', async () => {
    const res = await composition('X', [
      layer({ type: 'shape' }),
      layer({ type: 'video', mediaId: imageId }),
    ]);
    expect(res.statusCode).toBe(400);
    expect(res.json().error.details).toHaveProperty(['config.layers.1.content.mediaId']);

    const bad = await composition('X', [
      layer({ type: 'widget', widget: 'clock', props: { color: 'rosso' } }),
    ]);
    expect(bad.json().error.details).toHaveProperty(['config.layers.0.content.props.color']);
  });

  it('prevents cycles and limits the depth', async () => {
    const a = await created('A', [layer({ type: 'shape' })]);
    const b = await created('B', [slideLayer(a.id)]);
    const c = await created('C', [slideLayer(b.id)]);

    // A can't include C (C → B → A) nor itself.
    const cycle = await update(a.id, 'A', [slideLayer(c.id)]);
    expect(cycle.statusCode).toBe(400);
    expect(cycle.json().error.details['config.layers.0.content.slideId'][0]).toMatch(/cycle/);
    expect((await update(a.id, 'A', [slideLayer(a.id)])).statusCode).toBe(400);

    // D → C → B → A are 3 levels: allowed. E → D would be the fourth.
    const d = await created('D', [slideLayer(c.id)]);
    const tooDeep = await composition('E', [slideLayer(d.id)]);
    expect(tooDeep.statusCode).toBe(400);
    expect(tooDeep.json().error.details['config.layers.0.content.slideId'][0]).toMatch(/at most 3/);
    // From below too: A can't include anything else, because it already has 3 levels above.
    const leaf = await created('Foglia', [layer({ type: 'shape' })]);
    expect((await update(a.id, 'A', [slideLayer(leaf.id)])).statusCode).toBe(400);

    const missing = await composition('F', [slideLayer(9999)]);
    expect(missing.json().error.details['config.layers.0.content.slideId'][0]).toMatch(
      /no longer exists/,
    );

    const detail = (await editor.get(`/api/slides/${a.id}`)).json();
    expect(detail.ancestors.sort()).toEqual([b.id, c.id, d.id].sort());
    expect(detail.usedBy).toEqual([{ kind: 'composition', id: b.id, name: 'B', count: 1 }]);
  });

  it('render-data and manifest include the nested slides and their media and widgets', async () => {
    const img = (
      await editor.post('/api/slides', {
        name: 'Foto',
        type: 'image',
        config: { mediaId: imageId },
      })
    ).json();
    const inner = await created('Interna', [
      slideLayer(img.id),
      layer({ type: 'widget', widget: 'feed', props: { url: 'https://example.com/rss' } }),
    ]);
    const outer = await created('Esterna', [slideLayer(inner.id), slideLayer(inner.id)]);

    const rd = (await editor.get(`/api/slides/${outer.id}/render-data`)).json();
    expect(Object.keys(rd.slides).map(Number).sort()).toEqual([img.id, inner.id].sort());
    expect(Object.keys(rd.media).map(Number)).toEqual([imageId]);

    const ch = (
      await editor.post('/api/channels', { name: 'C', slug: 'c', layout: 'slideshow' })
    ).json();
    await editor.put(`/api/channels/${ch.id}/items`, { items: [{ slideId: outer.id }] });
    const m = (await editor.get(`/api/channels/${ch.id}/preview-manifest`)).json();
    expect(Object.keys(m.slides).map(Number).sort()).toEqual([img.id, inner.id, outer.id].sort());
    expect(m.media[imageId]).toBeDefined();
    expect(m.channels[ch.id].items).toHaveLength(1);
    expect(Object.values(m.dataSources)).toMatchObject([
      { source: 'feed', params: { url: 'https://example.com/rss' } },
    ]);
    expect((await editor.get(`/api/slides/${inner.id}`)).json().usedBy[0].count).toBe(2);
  });

  it('deletion asks for confirmation and, when forced, removes the layers from compositions', async () => {
    const a = await created('A', [layer({ type: 'shape' })]);
    const b = await created('B', [slideLayer(a.id), layer({ type: 'shape' })]);

    const res = await editor.delete(`/api/slides/${a.id}`);
    expect(res.statusCode).toBe(409);
    expect(res.json().error.details.usedBy).toEqual([
      { kind: 'composition', id: b.id, name: 'B', count: 1 },
    ]);

    const bulk = await editor.post('/api/slides/bulk', {
      selection: { ids: [a.id] },
      action: { type: 'delete' },
    });
    expect(bulk.json().skipped[0].reason).toMatch(/composition/);

    expect((await editor.delete(`/api/slides/${a.id}?force=true`)).statusCode).toBe(204);
    const after = (await editor.get(`/api/slides/${b.id}`)).json();
    expect(after.config.layers.map((l: { content: { type: string } }) => l.content.type)).toEqual([
      'shape',
    ]);
  });

  it('the copy keeps the included slides', async () => {
    const a = await created('A', [layer({ type: 'shape' })]);
    const b = await created('B', [slideLayer(a.id)]);
    const copy = (await editor.post(`/api/slides/${b.id}/duplicate`)).json();
    const usedBy = (await editor.get(`/api/slides/${a.id}`)).json().usedBy;
    expect(usedBy.map((u: { id: number }) => u.id).sort()).toEqual([b.id, copy.id].sort());
  });
});
