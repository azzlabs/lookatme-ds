import type { Manifest } from '@lookatme/shared';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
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
  t = await createTestApp('/nonexistent', { refreshDebounceMs: 10, offlineNotifyMs: 50 });
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  await createUser(t.db, { email: 'admin@example.com', role: 'admin' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
});
afterEach(() => t.close());

async function setupScreen() {
  const [m] = (
    await editor.upload('/api/media', [{ filename: 'a.png', content: await makePng() }])
  ).json();
  const slide = (
    await editor.post('/api/slides', { name: 'S', type: 'image', config: { mediaId: m.id } })
  ).json();
  const channel = (
    await editor.post('/api/channels', { name: 'Hall', slug: 'hall', layout: 'slideshow' })
  ).json();
  await editor.put(`/api/channels/${channel.id}/items`, {
    items: [{ slideId: slide.id, durationMs: 7000 }],
  });
  const screen = (
    await editor.post('/api/screens', {
      name: 'Reception',
      slug: 'reception',
      defaultChannelId: channel.id,
    })
  ).json();
  return { m, slide, channel, screen };
}

interface Msg {
  type: string;
  version?: string;
  manifestVersion?: string;
  serverTime?: number;
  [key: string]: unknown;
}

const messages = (ws: WebSocket) => {
  const queue: Msg[] = [];
  const waiters: ((v: Msg) => void)[] = [];
  ws.on('message', (d) => {
    const msg = JSON.parse(String(d));
    const w = waiters.shift();
    if (w) w(msg);
    else queue.push(msg);
  });
  return () =>
    new Promise<Msg>((resolve, reject) => {
      if (queue.length) return resolve(queue.shift()!);
      const timer = setTimeout(() => reject(new Error('Nessun messaggio')), 2000);
      waiters.push((v) => {
        clearTimeout(timer);
        resolve(v);
      });
    });
};

const hello = (ws: WebSocket, manifestVersion: string | null = null) =>
  ws.send(
    JSON.stringify({
      type: 'hello',
      playerVersion: 'test',
      userAgent: 'vitest',
      viewport: { w: 1920, h: 1080 },
      manifestVersion,
      sentAt: Date.now(),
    }),
  );

describe('schermi', () => {
  it('crea uno schermo con chiave pubblica e canale predefinito', async () => {
    const { screen, channel } = await setupScreen();
    expect(screen.publicKey).toMatch(/^[A-Za-z0-9_-]{32}$/);
    expect(screen).toMatchObject({
      online: false,
      defaultChannel: { id: channel.id, name: 'Hall' },
    });
    expect((await editor.get('/api/stats')).json()).toMatchObject({
      screens: { total: 1, online: 0 },
      channels: 1,
      slides: 1,
      media: { count: 1 },
    });
  });

  it('rifiuta un canale inesistente', async () => {
    const res = await editor.post('/api/screens', { name: 'X', slug: 'x', defaultChannelId: 999 });
    expect(res.statusCode).toBe(400);
  });
});

describe('manifest', () => {
  it('contiene canale, slide e media risolti, con ETag', async () => {
    const { screen, channel, slide, m } = await setupScreen();
    const res = await t.app.inject({
      method: 'GET',
      url: `/api/player/${screen.publicKey}/manifest`,
    });
    expect(res.statusCode).toBe(200);
    const manifest = res.json() as Manifest;
    expect(manifest).toMatchObject({
      timezone: 'Europe/Rome',
      defaultChannelId: channel.id,
      screen: { name: 'Reception', width: 1920, height: 1080 },
    });
    expect(manifest.channels[channel.id]!.items).toEqual([
      expect.objectContaining({ slideId: slide.id, durationMs: 7000, untilEnd: false }),
    ]);
    expect(manifest.slides[slide.id]).toMatchObject({ type: 'image' });
    expect(manifest.media[m.id]).toMatchObject({ url: m.url });

    const cached = await t.app.inject({
      method: 'GET',
      url: `/api/player/${screen.publicKey}/manifest`,
      headers: { 'if-none-match': res.headers.etag as string },
    });
    expect(cached.statusCode).toBe(304);
  });

  it('esclude elementi disattivati e scaduti, include quelli futuri', async () => {
    const { screen, channel, slide } = await setupScreen();
    const now = Date.now();
    await editor.put(`/api/channels/${channel.id}/items`, {
      items: [
        { slideId: slide.id, isEnabled: false },
        { slideId: slide.id, validTo: now - 1000 },
        { slideId: slide.id, validFrom: now + 60_000 },
      ],
    });
    const manifest = (
      await t.app.inject({ url: `/api/player/${screen.publicKey}/manifest` })
    ).json() as Manifest;
    expect(manifest.channels[channel.id]!.items).toHaveLength(1);
  });

  it('chiave sconosciuta → 404', async () => {
    const res = await t.app.inject({ url: '/api/player/chiave-inesistente-1234/manifest' });
    expect(res.statusCode).toBe(404);
  });
});

describe('WebSocket del player', () => {
  it('hello → welcome con versione e ora del server; lo schermo risulta online', async () => {
    const { screen } = await setupScreen();
    const ws = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
    const next = messages(ws);
    hello(ws);
    const welcome = await next();
    expect(welcome).toMatchObject({ type: 'welcome', manifestVersion: expect.any(String) });
    expect(Math.abs(welcome.serverTime! - Date.now())).toBeLessThan(5000);

    const detail = (await editor.get(`/api/screens/${screen.id}`)).json();
    expect(detail).toMatchObject({ online: true, playerInfo: { userAgent: 'vitest' } });
    expect((await editor.get('/api/screens?status=online')).json().total).toBe(1);
    ws.terminate();
  });

  it('avvisa il player quando il contenuto cambia (e solo allora)', async () => {
    const { screen, slide } = await setupScreen();
    const ws = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
    const next = messages(ws);
    hello(ws);
    const { manifestVersion } = await next();

    await editor.put(`/api/slides/${slide.id}`, {
      name: 'S',
      type: 'image',
      config: {
        mediaId: (await editor.get(`/api/slides/${slide.id}`)).json().config.mediaId,
        fit: 'contain',
      },
    });
    const updated = await next();
    expect(updated.type).toBe('manifest:updated');
    expect(updated.version).not.toBe(manifestVersion);

    // Un tag non cambia il manifest: nessun messaggio.
    await editor.post('/api/tags', { name: 'Nuovo' });
    await expect(next()).rejects.toThrow('Nessun messaggio');
    ws.terminate();
  });

  it('inoltra i comandi e segnala lo stato alla dashboard', async () => {
    const { screen, channel, slide } = await setupScreen();
    const ws = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
    const next = messages(ws);
    hello(ws);
    await next();
    ws.send(JSON.stringify({ type: 'status', channelId: channel.id, slideId: slide.id }));
    await new Promise((r) => setTimeout(r, 50));

    const res = await editor.post(`/api/screens/${screen.id}/commands`, { command: 'identify' });
    expect(res.json()).toEqual({ delivered: 1 });
    expect(await next()).toEqual({ type: 'command', command: 'identify' });

    const detail = (await editor.get(`/api/screens/${screen.id}`)).json();
    expect(detail).toMatchObject({
      currentChannelId: channel.id,
      currentSlideId: slide.id,
      currentSlideName: 'S',
    });
    ws.terminate();
  });

  it('rigenerare la chiave disconnette il player', async () => {
    const { screen } = await setupScreen();
    const ws = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
    const next = messages(ws);
    const closed = new Promise<number>((r) => ws.once('close', (c) => r(c)));
    const admin = new TestClient(t.app);
    await admin.login('admin@example.com');
    const res = await admin.post(`/api/screens/${screen.id}/regenerate-key`);
    expect(res.json().publicKey).not.toBe(screen.publicKey);
    expect(await next()).toEqual({ type: 'screen:revoked' });
    expect(await closed).toBe(4410);
    expect(
      (await t.app.inject({ url: `/api/player/${screen.publicKey}/manifest` })).statusCode,
    ).toBe(404);
  });

  it('chiave sconosciuta → chiusura 4404', async () => {
    const ws = await t.app.injectWS('/api/ws/player?key=chiave-inesistente-1234');
    expect(await new Promise((r) => ws.once('close', (c) => r(c)))).toBe(4404);
  });

  it('notifica la dashboard quando uno schermo resta offline', async () => {
    const { screen } = await setupScreen();
    const adminWs = await t.app.injectWS('/api/ws/admin', { headers: { cookie: editor.cookie! } });
    const adminNext = messages(adminWs);
    const ws = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
    hello(ws);
    ws.terminate();

    const seen: Msg[] = [];
    for (let i = 0; i < 6; i++) {
      const msg = await adminNext().catch(() => null);
      if (!msg) break;
      seen.push(msg);
      if (msg.type === 'notification') break;
    }
    expect(seen).toContainEqual(
      expect.objectContaining({ type: 'screen:status', screenId: screen.id, online: false }),
    );
    expect(seen.at(-1)).toMatchObject({
      type: 'notification',
      level: 'warning',
      link: `/admin/screens/${screen.id}`,
    });
    adminWs.terminate();
  });
});
