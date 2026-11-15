import type { Manifest } from '@lookatme/shared';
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
let screen: { id: number; publicKey: string };
let hall: { id: number };
let promo: { id: number };

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
  const [m] = (
    await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }])
  ).json();
  const slide = (
    await editor.post('/api/slides', { name: 'S', type: 'image', config: { mediaId: m.id } })
  ).json();
  hall = (
    await editor.post('/api/channels', { name: 'Hall', slug: 'hall', layout: 'slideshow' })
  ).json();
  promo = (
    await editor.post('/api/channels', { name: 'Promo', slug: 'promo', layout: 'slideshow' })
  ).json();
  for (const c of [hall, promo]) {
    await editor.put(`/api/channels/${c.id}/items`, { items: [{ slideId: slide.id }] });
  }
  screen = (
    await editor.post('/api/screens', {
      name: 'Reception',
      slug: 'reception',
      defaultChannelId: hall.id,
    })
  ).json();
});
afterEach(() => t.close());

const createRule = async (body: Record<string, unknown>) => {
  const res = await editor.post(`/api/screens/${screen.id}/schedules`, body);
  expect(res.statusCode).toBe(201);
  return res.json();
};

describe('programmazione', () => {
  it('crea, modifica ed elimina una regola', async () => {
    const r = await createRule({
      channelId: promo.id,
      name: 'Colazione',
      startTime: '07:00',
      endTime: '11:00',
      daysOfWeek: 31,
    });
    expect(r).toMatchObject({
      name: 'Colazione',
      screen: { id: screen.id, name: 'Reception' },
      channel: { id: promo.id, name: 'Promo' },
      priority: 0,
      isEnabled: true,
    });
    const updated = (
      await editor.put(`/api/schedules/${r.id}`, {
        channelId: promo.id,
        name: 'Brunch',
        priority: 5,
      })
    ).json();
    expect(updated).toMatchObject({ name: 'Brunch', priority: 5, startTime: null });
    expect((await editor.delete(`/api/schedules/${r.id}`)).statusCode).toBe(204);
    expect((await editor.get(`/api/schedules/${r.id}`)).statusCode).toBe(404);
  });

  it('valida orari, giorni, date e canale', async () => {
    const bad = await editor.post(`/api/screens/${screen.id}/schedules`, {
      channelId: promo.id,
      startTime: '7:00',
      daysOfWeek: 0,
      startDate: '2026-12-10',
      endDate: '2026-12-01',
    });
    expect(bad.statusCode).toBe(400);
    expect(Object.keys(bad.json().error.details)).toEqual(
      expect.arrayContaining(['startTime', 'daysOfWeek', 'endDate']),
    );
    const noChannel = await editor.post(`/api/screens/${screen.id}/schedules`, { channelId: 999 });
    expect(noChannel.statusCode).toBe(400);
  });

  it('il manifest contiene le regole e i canali programmati', async () => {
    const r = await createRule({ channelId: promo.id, startTime: '07:00', endTime: '11:00' });
    await createRule({ channelId: promo.id, endDate: '2020-01-01' }); // scaduta: esclusa
    await createRule({ channelId: promo.id, isEnabled: false }); // sospesa: esclusa
    const manifest = (
      await t.app.inject({ url: `/api/player/${screen.publicKey}/manifest` })
    ).json() as Manifest;
    expect(manifest.schedules).toEqual([
      expect.objectContaining({ id: r.id, channelId: promo.id, startTime: '07:00' }),
    ]);
    expect(Object.keys(manifest.channels).map(Number).sort()).toEqual([hall.id, promo.id].sort());
  });

  it('lista con filtri di stato e azioni bulk', async () => {
    await createRule({ channelId: promo.id, name: 'Scaduta', endDate: '2020-01-01' });
    await createRule({ channelId: promo.id, name: 'Futura', startDate: '2099-01-01' });
    await createRule({ channelId: hall.id, name: 'Sempre' });
    const names = async (qs: string) =>
      (await editor.get(`/api/schedules?${qs}&sort=name&order=asc`))
        .json()
        .items.map((s: { name: string }) => s.name);
    expect(await names('state=expired')).toEqual(['Scaduta']);
    expect(await names('state=future')).toEqual(['Futura']);
    expect(await names('state=active')).toEqual(['Sempre']);
    expect(await names(`channelId=${promo.id}`)).toEqual(['Futura', 'Scaduta']);

    await editor.post('/api/schedules/bulk', {
      selection: { filter: { channelId: String(promo.id) } },
      action: { type: 'disable' },
    });
    expect(await names('enabled=false')).toEqual(['Futura', 'Scaduta']);
  });

  it('timeline e dettaglio dello schermo', async () => {
    await createRule({ channelId: promo.id, name: 'Sempre promo', priority: 1 });
    const today = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date());
    const timeline = (
      await editor.get(`/api/screens/${screen.id}/timeline?from=${today}&to=${today}`)
    ).json();
    expect(timeline).toEqual([expect.objectContaining({ channelId: promo.id })]);

    const detail = (await editor.get(`/api/screens/${screen.id}`)).json();
    expect(detail).toMatchObject({
      scheduleCount: 1,
      scheduled: { channel: { id: promo.id, name: 'Promo' }, schedule: { name: 'Sempre promo' } },
    });
    expect(
      (await editor.get(`/api/screens/${screen.id}/timeline?from=${today}&to=2099-01-01`))
        .statusCode,
    ).toBe(400);
  });

  it('prossimi cambi di canale per la dashboard', async () => {
    // Fascia di un'ora che inizia tra due ore (ora di Roma), tutti i giorni.
    const fmt = (ms: number) =>
      new Intl.DateTimeFormat('it-IT', {
        timeZone: 'Europe/Rome',
        hour: '2-digit',
        minute: '2-digit',
        hourCycle: 'h23',
      }).format(ms);
    const start = fmt(Date.now() + 2 * 3_600_000);
    const end = fmt(Date.now() + 3 * 3_600_000);
    await createRule({ channelId: promo.id, name: 'Breve', startTime: start, endTime: end });
    const upcoming = (await editor.get('/api/schedules/upcoming?hours=24')).json();
    expect(upcoming[0]).toMatchObject({
      screen: { name: 'Reception' },
      channel: { name: 'Promo' },
      scheduleName: 'Breve',
    });
    expect(upcoming[1]).toMatchObject({ channel: { name: 'Hall' }, scheduleName: null });
  });

  it('eliminare il canale elimina le sue regole', async () => {
    await createRule({ channelId: promo.id });
    await editor.delete(`/api/channels/${promo.id}`);
    expect((await editor.get('/api/schedules')).json().total).toBe(0);
  });
});
