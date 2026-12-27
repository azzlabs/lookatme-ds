import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createTestApp, createUser, TestClient, type TestApp } from '../../test/helpers.js';

let t: TestApp;
let admin: TestClient;
let adminId: number;

beforeEach(async () => {
  t = await createTestApp();
  adminId = (
    await createUser(t.db, { email: 'admin@example.com', role: 'admin', name: 'Anna Admin' })
  ).id;
  admin = new TestClient(t.app);
  await admin.login('admin@example.com');
});
afterEach(() => t.close());

describe('permessi', () => {
  it('solo gli admin gestiscono gli utenti', async () => {
    await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
    const editor = new TestClient(t.app);
    await editor.login('editor@example.com');
    expect((await editor.get('/api/users')).statusCode).toBe(403);
    expect((await new TestClient(t.app).get('/api/users')).statusCode).toBe(401);
  });
});

describe('lista', () => {
  beforeEach(async () => {
    await createUser(t.db, { email: 'nicolo@example.com', name: 'Nicolò Bianchi', role: 'viewer' });
    await createUser(t.db, {
      email: 'zeno@example.com',
      name: 'Zeno',
      role: 'editor',
      isActive: false,
    });
    await createUser(t.db, { email: 'bea@example.com', name: 'Beatrice', role: 'editor' });
  });

  it('pagina e ordina', async () => {
    const res = (await admin.get('/api/users?pageSize=10&sort=name&order=desc')).json();
    expect(res.total).toBe(4);
    expect(res.items.map((u: { name: string }) => u.name)).toEqual([
      'Zeno',
      'Nicolò Bianchi',
      'Beatrice',
      'Anna Admin',
    ]);
  });

  it('cerca senza distinzione di maiuscole e accenti', async () => {
    const res = (await admin.get('/api/users?q=NICOLO')).json();
    expect(res.items.map((u: { email: string }) => u.email)).toEqual(['nicolo@example.com']);
  });

  it('filtra per ruolo (valori multipli) e stato', async () => {
    const byRole = (await admin.get('/api/users?role=viewer,admin')).json();
    expect(byRole.total).toBe(2);
    const inactive = (await admin.get('/api/users?active=false')).json();
    expect(inactive.items.map((u: { name: string }) => u.name)).toEqual(['Zeno']);
  });

  it('rifiuta parametri non ammessi', async () => {
    expect((await admin.get('/api/users?sort=passwordHash')).statusCode).toBe(400);
    expect((await admin.get('/api/users?pageSize=7')).statusCode).toBe(400);
  });

  it('non trapela nessun hash', async () => {
    const res = await admin.get('/api/users');
    expect(res.body).not.toContain('argon2');
  });
});

describe('creazione e modifica', () => {
  it('genera una password temporanea se non indicata', async () => {
    const res = await admin.post('/api/users', {
      name: 'Nuovo',
      email: 'nuovo@example.com',
      role: 'editor',
    });
    expect(res.statusCode).toBe(201);
    const { user, temporaryPassword } = res.json();
    expect(user.mustChangePassword).toBe(true);
    expect(temporaryPassword).toMatch(/^\w{4}-\w{4}-\w{4}$/);
    await new TestClient(t.app).login('nuovo@example.com', temporaryPassword);
  });

  it('rifiuta email duplicate', async () => {
    const res = await admin.post('/api/users', {
      name: 'Doppio',
      email: 'ADMIN@example.com',
      role: 'viewer',
      password: 'password-valida',
    });
    expect(res.statusCode).toBe(409);
  });

  it("protegge l'ultimo admin e il proprio account", async () => {
    expect((await admin.patch(`/api/users/${adminId}`, { isActive: false })).statusCode).toBe(409);
    expect((await admin.patch(`/api/users/${adminId}`, { role: 'editor' })).statusCode).toBe(409);
    expect((await admin.delete(`/api/users/${adminId}`)).statusCode).toBe(409);
  });

  it('disattivare un utente chiude le sue sessioni', async () => {
    const u = await createUser(t.db, { email: 'mario@example.com' });
    const mario = new TestClient(t.app);
    await mario.login('mario@example.com');
    await admin.patch(`/api/users/${u.id}`, { isActive: false });
    expect((await mario.get('/api/auth/me')).statusCode).toBe(401);
  });

  it('reimposta la password', async () => {
    const u = await createUser(t.db, { email: 'mario@example.com' });
    const { temporaryPassword } = (await admin.post(`/api/users/${u.id}/reset-password`)).json();
    const mario = new TestClient(t.app);
    const res = await mario.login('mario@example.com', temporaryPassword);
    expect(res.json().mustChangePassword).toBe(true);
  });

  it('elimina un utente', async () => {
    const u = await createUser(t.db, { email: 'mario@example.com' });
    expect((await admin.delete(`/api/users/${u.id}`)).statusCode).toBe(204);
    expect((await admin.get(`/api/users/${u.id}`)).statusCode).toBe(404);
  });
});

describe('azioni bulk', () => {
  it('disattiva per id saltando il proprio account', async () => {
    const a = await createUser(t.db, { email: 'a@example.com' });
    const res = await admin.post('/api/users/bulk', {
      selection: { ids: [a.id, adminId] },
      action: { type: 'deactivate' },
    });
    expect(res.json()).toEqual({
      affected: 1,
      skipped: [{ id: adminId, reason: "You can't deactivate your own account" }],
    });
  });

  it('agisce su tutti i risultati di un filtro, meno gli esclusi', async () => {
    const a = await createUser(t.db, { email: 'a@example.com', role: 'viewer' });
    const b = await createUser(t.db, { email: 'b@example.com', role: 'viewer' });
    await createUser(t.db, { email: 'c@example.com', role: 'editor' });
    const res = await admin.post('/api/users/bulk', {
      selection: { filter: { role: 'viewer' }, excludeIds: [b.id] },
      action: { type: 'deactivate' },
    });
    expect(res.json().affected).toBe(1);

    const inactive = (await admin.get('/api/users?active=false')).json();
    expect(inactive.items.map((u: { id: number }) => u.id)).toEqual([a.id]);
    // the editor doesn't match the filter and stays active
    const active = (await admin.get('/api/users?active=true&role=editor')).json();
    expect(active.total).toBe(1);
  });
});
