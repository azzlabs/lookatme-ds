import { describe, expect, it } from 'vitest';
import { loadConfig } from './config.js';

describe('config', () => {
  it('cookie Secure solo con PUBLIC_URL in HTTPS, salvo override', () => {
    expect(loadConfig({}).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'http://192.168.1.10:3000' }).cookieSecure).toBe(false);
    expect(loadConfig({ PUBLIC_URL: 'https://signage.example.com' }).cookieSecure).toBe(true);
    expect(loadConfig({ PUBLIC_URL: 'https://x.it', COOKIE_SECURE: 'false' }).cookieSecure).toBe(
      false,
    );
  });

  it('in produzione richiede SESSION_SECRET', () => {
    expect(() => loadConfig({ NODE_ENV: 'production' })).toThrow(/SESSION_SECRET/);
  });
});
