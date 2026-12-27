import type { WebSocket } from 'ws';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, TestClient, type TestApp } from '../../test/helpers.js';

let t: TestApp;
let editor: TestClient;
/** Operator page: no session, only the token in the URL. */
let operator: TestClient;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
  operator = new TestClient(t.app);
});
afterEach(() => t.close());

async function newCounter(body: Record<string, unknown> = {}) {
  const res = await editor.post('/api/counters', { name: 'Anagrafe', ...body });
  expect(res.statusCode, res.body).toBe(201);
  return res.json();
}

const next = (token: string, label = 'Sportello 1') =>
  operator.post(`/api/call/${token}/next`, { label });
const prev = (token: string, label = 'Sportello 1') =>
  operator.post(`/api/call/${token}/prev`, { label });

const queue = (ws: WebSocket) => {
  const got: unknown[] = [];
  const waiters: ((v: unknown) => void)[] = [];
  ws.on('message', (d) => {
    const msg = JSON.parse(String(d));
    const w = waiters.shift();
    if (w) w(msg);
    else got.push(msg);
  });
  return () =>
    new Promise<Record<string, unknown>>((resolve, reject) => {
      if (got.length) return resolve(got.shift() as Record<string, unknown>);
      const timer = setTimeout(() => reject(new Error('Nessun messaggio')), 2000);
      waiters.push((v) => {
        clearTimeout(timer);
        resolve(v as Record<string, unknown>);
      });
    });
};

describe('contatori', () => {
  it('gli operatori chiamano il prossimo numero con la loro targhetta', async () => {
    const c = await newCounter();
    expect(c).toMatchObject({ value: 0, keepHistory: true, wrapAt: null, callCount: 0 });
    expect(c.publicToken).toMatch(/^[\w-]{20,}$/);

    expect((await operator.get(`/api/call/${c.publicToken}`)).json()).toMatchObject({
      name: 'Anagrafe',
      value: 0,
      lastCall: null,
    });
    const r1 = await next(c.publicToken, 'Sportello 1');
    expect(r1.statusCode).toBe(200);
    expect(r1.json()).toMatchObject({ value: 1, lastCall: { number: 1, label: 'Sportello 1' } });
    await next(c.publicToken, 'Sportello 2');

    const detail = (await editor.get(`/api/counters/${c.id}`)).json();
    expect(detail).toMatchObject({ value: 2, callCount: 2, lastCall: { label: 'Sportello 2' } });
    const calls = (await editor.get(`/api/counters/${c.id}/calls?q=sportello%202`)).json();
    expect(calls.total).toBe(1);
    expect(calls.items[0]).toMatchObject({ number: 2, label: 'Sportello 2' });
  });

  it("il tasto indietro corregge l'ultima chiamata", async () => {
    const c = await newCounter();
    await next(c.publicToken);
    await next(c.publicToken);
    const r = await prev(c.publicToken);
    expect(r.json()).toMatchObject({ value: 1, lastCall: { number: 1 } });
    expect((await editor.get(`/api/counters/${c.id}`)).json().callCount).toBe(1);
    await prev(c.publicToken);
    expect((await prev(c.publicToken)).json().value).toBe(0); // doesn't go below zero
  });

  it('riparte da 1 dopo il numero massimo e può non tenere lo storico', async () => {
    const c = await newCounter({ wrapAt: 2, keepHistory: false });
    await next(c.publicToken);
    await next(c.publicToken);
    expect((await next(c.publicToken)).json().value).toBe(1);
    expect((await editor.get(`/api/counters/${c.id}`)).json().callCount).toBe(0);
  });

  it('valida la targhetta, il token e limita le chiamate a raffica', async () => {
    const c = await newCounter();
    expect(
      (await operator.post(`/api/call/${c.publicToken}/next`, { label: ' ' })).statusCode,
    ).toBe(400);
    expect((await next('token-inesistente')).statusCode).toBe(404);
    const codes = [];
    for (let i = 0; i < 7; i++) codes.push((await next(c.publicToken)).statusCode);
    expect(codes.filter((x) => x === 429).length).toBeGreaterThan(0);
  });

  it('azzera, rigenera il link e richiede i permessi in dashboard', async () => {
    const c = await newCounter();
    await next(c.publicToken);
    const reset = await editor.post(`/api/counters/${c.id}/reset`, {
      value: 0,
      clearHistory: true,
    });
    expect(reset.json()).toMatchObject({ value: 0, callCount: 0 });

    const regenerated = (await editor.post(`/api/counters/${c.id}/regenerate-token`)).json();
    expect(regenerated.publicToken).not.toBe(c.publicToken);
    expect((await next(c.publicToken)).statusCode).toBe(404);
    expect((await next(regenerated.publicToken)).statusCode).toBe(200);

    expect((await operator.get('/api/counters')).statusCode).toBe(401);
    await createUser(t.db, { email: 'viewer@example.com', role: 'viewer' });
    const viewer = new TestClient(t.app);
    await viewer.login('viewer@example.com');
    expect((await viewer.get('/api/counters')).json().total).toBe(1);
    expect((await viewer.post(`/api/counters/${c.id}/reset`, {})).statusCode).toBe(403);
  });

  it('la ricerca e l’ordinamento della lista', async () => {
    await newCounter({ name: 'Ufficio tributi' });
    await newCounter({ name: 'Anagrafe' });
    const list = (await editor.get('/api/counters?q=tributi')).json();
    expect(list.items.map((x: { name: string }) => x.name)).toEqual(['Ufficio tributi']);
    const sorted = (await editor.get('/api/counters?sort=name&order=asc')).json();
    expect(sorted.items.map((x: { name: string }) => x.name)).toEqual([
      'Anagrafe',
      'Ufficio tributi',
    ]);
  });

  it('i widget ricevono valore e storico; gli operatori collegati gli aggiornamenti', async () => {
    const c = await newCounter();
    const data = async () => (await editor.get(`/api/widgets/data/counter?id=${c.id}`)).json();
    expect((await data()).data).toMatchObject({ id: c.id, value: 0, calls: [] });

    let nextMsg: ReturnType<typeof queue> = () => Promise.reject(new Error('non collegato'));
    // The server sends the state as soon as you connect: the listener must be attached right away.
    const ws = await t.app.injectWS(
      `/api/ws/call?token=${c.publicToken}`,
      {},
      {
        onInit: (socket) => {
          nextMsg = queue(socket);
        },
      },
    );
    expect(await nextMsg()).toMatchObject({ type: 'state', state: { value: 0 } });

    await next(c.publicToken, 'Sportello 3');
    expect(await nextMsg()).toMatchObject({ type: 'state', state: { value: 1 } });
    // The source cache was updated immediately, without waiting for it to expire.
    expect((await data()).data).toMatchObject({
      value: 1,
      calls: [{ number: 1, label: 'Sportello 3' }],
    });
    ws.terminate();

    await editor.delete(`/api/counters/${c.id}`);
    expect((await data()).error).toMatch(/non trovato/);
    const gone = await t.app.injectWS(`/api/ws/call?token=${c.publicToken}`);
    const closed = await new Promise<number>((r) => gone.on('close', (code) => r(code)));
    expect(closed).toBe(4404);
  });

  it('due operatori insieme ottengono numeri diversi', async () => {
    const c = await newCounter();
    const results = await Promise.all([
      next(c.publicToken, 'A'),
      next(c.publicToken, 'B'),
      next(c.publicToken, 'C'),
    ]);
    const values = results.map((r) => r.json().value).sort();
    expect(values).toEqual([1, 2, 3]);
  });
});
