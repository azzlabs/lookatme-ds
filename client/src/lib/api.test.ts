import { describe, expect, it } from 'vitest';
import { ApiClientError, apiFetch } from './api.js';

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

describe('apiFetch', () => {
  it('returns the JSON and sends the standard headers', async () => {
    let sent: Headers | undefined;
    const result = await apiFetch<{ ok: boolean }>(
      '/api/x',
      { method: 'POST', body: { a: 1 } },
      (_url, init) => {
        sent = new Headers(init?.headers);
        return Promise.resolve(json(200, { ok: true }));
      },
    );
    expect(result).toEqual({ ok: true });
    expect(sent?.get('X-Requested-With')).toBe('lookatme');
    expect(sent?.get('Content-Type')).toBe('application/json');
  });

  it('converts errors in the standard format', async () => {
    const err = await apiFetch('/api/x', {}, () =>
      Promise.resolve(json(409, { error: { code: 'IN_USE', message: 'In uso', details: [1] } })),
    ).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ApiClientError);
    expect(err).toMatchObject({ status: 409, code: 'IN_USE', message: 'In uso', details: [1] });
  });

  it('handles non-JSON responses and network errors', async () => {
    const htmlErr = await apiFetch('/api/x', {}, () =>
      Promise.resolve(new Response('<html>', { status: 502 })),
    ).catch((e: unknown) => e);
    expect(htmlErr).toMatchObject({ status: 502, code: 'INTERNAL_ERROR' });

    const netErr = await apiFetch('/api/x', {}, () =>
      Promise.reject(new TypeError('offline')),
    ).catch((e: unknown) => e);
    expect(netErr).toMatchObject({ status: 0, code: 'NETWORK_ERROR' });
  });
});
