import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { auditLog } from '../../db/schema.js';
import { getSettings } from '../../lib/settings.js';
import {
  createTestApp,
  createUser,
  TEST_PASSWORD,
  TestClient,
  type TestApp,
} from '../../test/helpers.js';

let t: TestApp;
let client: TestClient;

beforeEach(async () => {
  t = await createTestApp();
  client = new TestClient(t.app);
});
afterEach(() => t.close());

const setupBody = {
  name: 'Admin',
  email: 'Admin@Example.com',
  password: 'una-password-lunga',
  timezone: 'Europe/London',
};

describe('configurazione iniziale', () => {
  it('crea il primo admin, imposta il fuso e apre la sessione', async () => {
    expect((await client.get('/api/setup')).json()).toEqual({ needsSetup: true });

    const res = await client.post('/api/setup', setupBody);
    expect(res.statusCode).toBe(201);
    expect(res.json()).toMatchObject({ email: 'admin@example.com', role: 'admin' });
    expect(getSettings(t.db).timezone).toBe('Europe/London');

    expect((await client.get('/api/auth/me')).statusCode).toBe(200);
    expect((await client.get('/api/setup')).json()).toEqual({ needsSetup: false });
  });

  it('si può fare una sola volta', async () => {
    await client.post('/api/setup', setupBody);
    const res = await new TestClient(t.app).post('/api/setup', { ...setupBody, email: 'x@y.it' });
    expect(res.statusCode).toBe(409);
  });

  it('valida i dati', async () => {
    const res = await client.post('/api/setup', {
      ...setupBody,
      password: 'corta',
      timezone: 'Marte/Base',
    });
    expect(res.statusCode).toBe(400);
    expect(Object.keys(res.json().error.details)).toEqual(
      expect.arrayContaining(['password', 'timezone']),
    );
  });
});

describe('language', () => {
  it('the setup language applies to the admin and to the screens', async () => {
    const res = await client.post('/api/setup', { ...setupBody, language: 'it' });
    expect(res.json()).toMatchObject({ language: 'it' });
    expect(getSettings(t.db).screenLanguage).toBe('it');
  });

  it("errors use the user's language, which can be changed in the profile", async () => {
    await createUser(t.db, { email: 'mario@example.com' });
    await client.login('mario@example.com');
    const wrong = () =>
      client.post('/api/auth/me/password', { currentPassword: 'x', newPassword: 'abcdefghijkl' });
    expect((await wrong()).json().error).toMatchObject({
      message: 'The current password is not correct',
      details: { currentPassword: ['Incorrect password'] },
    });

    const me = await client.patch('/api/auth/me', {
      name: 'Mario',
      email: 'mario@example.com',
      language: 'it',
    });
    expect(me.json()).toMatchObject({ language: 'it' });
    expect((await wrong()).json().error).toMatchObject({
      message: 'La password attuale non è corretta',
      details: { currentPassword: ['Password non corretta'] },
    });

    const invalid = await client.patch('/api/auth/me', { name: '', email: 'mario@example.com' });
    expect(invalid.json().error).toMatchObject({
      message: 'Dati non validi',
      details: { name: ['Campo obbligatorio'] },
    });
  });
});

describe('login', () => {
  beforeEach(() => createUser(t.db, { email: 'mario@example.com' }));

  it('accetta credenziali corrette (email senza distinzione di maiuscole)', async () => {
    const res = await client.post('/api/auth/login', {
      email: ' Mario@Example.com ',
      password: TEST_PASSWORD,
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ email: 'mario@example.com', role: 'editor' });
    const cookie = res.cookies.find((c) => c.name === 'lam_sid')!;
    expect(cookie.httpOnly).toBe(true);
    expect(cookie.sameSite).toBe('Lax');
    expect(cookie.expires).toBeUndefined(); // without "Remember me" it is a session cookie
  });

  it('con "Ricordami" il cookie ha una scadenza', async () => {
    const res = await client.login('mario@example.com', TEST_PASSWORD, true);
    const cookie = res.cookies.find((c) => c.name === 'lam_sid')!;
    expect(cookie.expires!.getTime()).toBeGreaterThan(Date.now() + 29 * 24 * 3600_000);
  });

  it('dà lo stesso errore per email inesistente e password sbagliata', async () => {
    const a = await client.post('/api/auth/login', {
      email: 'nessuno@x.it',
      password: 'xxxxxxxxxx',
    });
    const b = await client.post('/api/auth/login', {
      email: 'mario@example.com',
      password: 'sbagliata!',
    });
    expect(a.statusCode).toBe(401);
    expect(b.statusCode).toBe(401);
    expect(a.json().error.message).toBe(b.json().error.message);
  });

  it('blocca dopo 5 tentativi falliti sulla stessa email', async () => {
    for (let i = 0; i < 5; i++) {
      await client.post('/api/auth/login', { email: 'mario@example.com', password: 'sbagliata!' });
    }
    const res = await client.post('/api/auth/login', {
      email: 'mario@example.com',
      password: TEST_PASSWORD,
    });
    expect(res.statusCode).toBe(429);
  });

  it('rifiuta gli utenti disattivati', async () => {
    await createUser(t.db, { email: 'off@example.com', isActive: false });
    const res = await client.post('/api/auth/login', {
      email: 'off@example.com',
      password: TEST_PASSWORD,
    });
    expect(res.statusCode).toBe(403);
  });

  it('registra accessi riusciti e falliti', async () => {
    await client.post('/api/auth/login', { email: 'mario@example.com', password: 'sbagliata!' });
    await client.login('mario@example.com');
    const actions = t.db
      .select()
      .from(auditLog)
      .all()
      .map((r) => r.action);
    expect(actions).toEqual(['login_failed', 'login']);
  });

  it('logout chiude la sessione', async () => {
    await client.login('mario@example.com');
    const cookie = client.cookie;
    expect((await client.post('/api/auth/logout')).statusCode).toBe(204);
    const other = new TestClient(t.app);
    other.cookie = cookie;
    expect((await other.get('/api/auth/me')).statusCode).toBe(401);
  });

  it('rifiuta cookie manomessi', async () => {
    await client.login('mario@example.com');
    client.cookie = client.cookie!.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a'));
    expect((await client.get('/api/auth/me')).statusCode).toBe(401);
  });
});

describe('cambio password', () => {
  it('richiede la password attuale e chiude le altre sessioni', async () => {
    await createUser(t.db, { email: 'mario@example.com' });
    const other = new TestClient(t.app);
    await other.login('mario@example.com');
    await client.login('mario@example.com');

    const wrong = await client.post('/api/auth/me/password', {
      currentPassword: 'sbagliata',
      newPassword: 'nuova-password-ok',
    });
    expect(wrong.statusCode).toBe(400);
    expect(wrong.json().error.details).toHaveProperty('currentPassword');

    const ok = await client.post('/api/auth/me/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: 'nuova-password-ok',
    });
    expect(ok.statusCode).toBe(204);
    expect((await client.get('/api/auth/me')).statusCode).toBe(200);
    expect((await other.get('/api/auth/me')).statusCode).toBe(401);

    await new TestClient(t.app).login('mario@example.com', 'nuova-password-ok');
  });

  it('con cambio obbligatorio blocca le altre API finché non si cambia', async () => {
    await createUser(t.db, { email: 'nuovo@example.com', role: 'admin', mustChangePassword: true });
    await client.login('nuovo@example.com');
    expect((await client.get('/api/auth/me')).json().mustChangePassword).toBe(true);

    const blocked = await client.get('/api/users');
    expect(blocked.statusCode).toBe(403);
    expect(blocked.json().error.details.reason).toBe('MUST_CHANGE_PASSWORD');

    await client.post('/api/auth/me/password', {
      currentPassword: TEST_PASSWORD,
      newPassword: 'nuova-password-ok',
    });
    expect((await client.get('/api/users')).statusCode).toBe(200);
  });
});

describe('sessioni', () => {
  it('elenca le sessioni e chiude le altre', async () => {
    await createUser(t.db, { email: 'mario@example.com' });
    const other = new TestClient(t.app);
    await other.login('mario@example.com');
    await client.login('mario@example.com');

    const list = (await client.get('/api/auth/me/sessions')).json();
    expect(list).toHaveLength(2);
    expect(list.filter((s: { current: boolean }) => s.current)).toHaveLength(1);

    const otherId = list.find((s: { current: boolean }) => !s.current).id;
    expect((await client.delete(`/api/auth/me/sessions/${otherId}`)).statusCode).toBe(204);
    expect((await other.get('/api/auth/me')).statusCode).toBe(401);
  });
});

describe('profilo', () => {
  it('aggiorna nome ed email, rifiutando email duplicate', async () => {
    await createUser(t.db, { email: 'mario@example.com' });
    await createUser(t.db, { email: 'luigi@example.com' });
    await client.login('mario@example.com');

    const dup = await client.patch('/api/auth/me', { name: 'Mario', email: 'luigi@example.com' });
    expect(dup.statusCode).toBe(409);

    const ok = await client.patch('/api/auth/me', { name: 'Mario Rossi', email: 'm@example.com' });
    expect(ok.json()).toMatchObject({ name: 'Mario Rossi', email: 'm@example.com' });
  });
});
