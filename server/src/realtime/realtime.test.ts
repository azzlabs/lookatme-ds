import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import { createTestApp, createUser, TestClient, type TestApp } from '../test/helpers.js';

let t: TestApp;
let editor: TestClient;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
});
afterEach(() => t.close());

const nextMessage = (ws: WebSocket) =>
  new Promise<unknown>((resolve) =>
    ws.once('message', (data) => resolve(JSON.parse(String(data)))),
  );
const closed = (ws: WebSocket) =>
  new Promise<number>((resolve) => ws.once('close', (code) => resolve(code)));

describe('WebSocket della dashboard', () => {
  it('rifiuta le connessioni senza sessione', async () => {
    const ws = await t.app.injectWS('/api/ws/admin');
    expect(await closed(ws)).toBe(4401);
  });

  it('notifica le modifiche ai dati', async () => {
    const ws = await t.app.injectWS('/api/ws/admin', { headers: { cookie: editor.cookie! } });
    const msg = nextMessage(ws);
    await editor.post('/api/tags', { name: 'Promo' });
    expect(await msg).toEqual({ type: 'data:changed', entity: 'tags' });
    ws.terminate();
  });

  it('chiude la connessione al logout', async () => {
    const ws = await t.app.injectWS('/api/ws/admin', { headers: { cookie: editor.cookie! } });
    const code = closed(ws);
    await editor.post('/api/auth/logout');
    expect(await code).toBe(4001);
  });
});
