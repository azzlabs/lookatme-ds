import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, TestClient, type TestApp } from '../test/helpers.js';
import { listUsers, resetUserPassword } from './userTools.js';

let t: TestApp;

beforeEach(async () => {
  t = await createTestApp();
  await createUser(t.db, { email: 'admin@example.com', role: 'admin', name: 'Admin' });
  await createUser(t.db, { email: 'editor@example.com', role: 'editor', isActive: false });
});
afterEach(() => t.close());

describe('userTools', () => {
  it('lists users ordered by id', () => {
    const rows = listUsers(t.db);
    expect(rows.map((u) => [u.email, u.role, u.isActive])).toEqual([
      ['admin@example.com', 'admin', true],
      ['editor@example.com', 'editor', false],
    ]);
  });

  it('generates a temporary password, forces the change and closes sessions', async () => {
    const old = new TestClient(t.app);
    expect((await old.login('admin@example.com')).statusCode).toBe(200);

    const r = await resetUserPassword(t.db, 'ADMIN@example.com');
    expect(r.temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}$/);
    expect(r.user.mustChangePassword).toBe(true);

    expect((await old.get('/api/auth/me')).statusCode).toBe(401);
    const fresh = new TestClient(t.app);
    expect((await fresh.login('admin@example.com', r.temporaryPassword)).statusCode).toBe(200);
  });

  it('accepts an id and an explicit password', async () => {
    const id = listUsers(t.db)[0]!.id;
    const r = await resetUserPassword(t.db, String(id), 'una-password-nuova-1');
    expect(r.temporaryPassword).toBeUndefined();
    const c = new TestClient(t.app);
    expect((await c.login('admin@example.com', 'una-password-nuova-1')).statusCode).toBe(200);
  });

  it('rejects unknown users and invalid passwords', async () => {
    await expect(resetUserPassword(t.db, 'nobody@example.com')).rejects.toThrow(/not found/);
    await expect(resetUserPassword(t.db, 'admin@example.com', 'x')).rejects.toThrow(/Password/);
  });
});
