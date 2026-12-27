import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('config', () => {
  it('Secure cookie only with an HTTPS PUBLIC_URL, unless overridden', () => {
    expect(loadConfig({}).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'http://192.168.1.10:3000' }).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'https://signage.example.com' }).cookieSecure).toBe(true);
    expect(loadConfig({ PUBLIC_URL: 'https://x.it', COOKIE_SECURE: 'false' }).cookieSecure).toBe(
      false,
    );
  });

  it('in production requires SESSION_SECRET', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
  });

  it('empty variables count as unset (docker-compose)', () => {
    const c = loadConfig({ PUBLIC_URL: '', COOKIE_SECURE: '', MAX_UPLOAD_MB: '' });
    expect(c.publicUrl).toBeUndefined();
    expect(c.cookieSecure).toBe(false);
    expect(c.maxUploadBytes).toBe(500 * 1024 * 1024);
    expect(() => loadConfig({ NODE_ENV: 'production', SESSION_SECRET: '' })).toThrow(
      /SESSION_SECRET/,
    );
  });
});
