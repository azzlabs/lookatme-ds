import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditLog } from '../../db/schema.js';
import { createTestApp, createUser, TestClient, type TestApp } from '../../test/helpers.js';

let t: TestApp;
let admin: TestClient;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'admin@example.com', role: 'admin', name: 'Anna' });
  admin = new TestClient(t.app);
  await admin.login('admin@example.com');
});
afterEach(() => t.close());

describe('registro attività', () => {
  it('è ordinato dal più recente e include il nome utente', async () => {
    await admin.put('/api/settings', { siteName: 'Hall', timezone: 'Europe/Rome' });
    const res = (await admin.get('/api/audit-log')).json();
    expect(res.items.map((e: { action: string }) => e.action)).toEqual(['update', 'login']);
    expect(res.items[0]).toMatchObject({ userName: 'Anna', entity: 'settings' });
  });

  it('filtra per azione, testo e intervallo di date nel fuso globale', async () => {
    const day = (iso: string) => new Date(iso).getTime();
    t.db
      .insert(auditLog)
      .values([
        // 14/11 alle 23:30 UTC = 15/11 alle 00:30 a Roma
        {
          action: 'delete',
          entity: 'user',
          details: { email: 'x@example.com' },
          createdAt: day('2026-11-14T23:30:00Z'),
        },
        {
          action: 'delete',
          entity: 'user',
          details: { email: 'y@example.com' },
          createdAt: day('2026-11-14T22:30:00Z'),
        },
      ])
      .run();

    const byDate = (
      await admin.get('/api/audit-log?action=delete&from=2026-11-15&to=2026-11-15')
    ).json();
    expect(byDate.total).toBe(1);
    expect(byDate.items[0].details).toEqual({ email: 'x@example.com' });

    const byText = (await admin.get('/api/audit-log?q=y@example')).json();
    expect(byText.total).toBe(1);
  });

  it('è riservato agli admin', async () => {
    await createUser(t.db, { email: 'v@example.com', role: 'viewer' });
    const viewer = new TestClient(t.app);
    await viewer.login('v@example.com');
    expect((await viewer.get('/api/audit-log')).statusCode).toBe(403);
    expect((await viewer.get('/api/settings')).statusCode).toBe(200);
    expect((await viewer.put('/api/settings', { siteName: 'x', timezone: 'UTC' })).statusCode).toBe(
      403,
    );
  });
});
