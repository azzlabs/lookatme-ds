import { existsSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Fetcher } from '../../lib/outbound.js';
import {
  createTestApp,
  createUser,
  makePng,
  TestClient,
  type TestApp,
} from '../../test/helpers.js';
import { previewImageOf } from './frameThumbs.js';

let t: TestApp;
let editor: TestClient;
let png: Buffer;

const pages: Record<string, string> = {
  'https://news.example/': `<html><head>
    <meta content="/img/cover.png" property="og:image">
    <title>Notizie</title></head></html>`,
  'https://plain.example/': '<html><head><title>Niente anteprima</title></head></html>',
};

const fetcher: Fetcher = async (url) => {
  if (url === 'https://news.example/img/cover.png') {
    return { status: 200, url, headers: new Headers(), body: '', bytes: png };
  }
  const html = pages[url];
  return { status: html ? 200 : 404, url, headers: new Headers(), body: html ?? '' };
};

beforeEach(async () => {
  png = await makePng();
  t = await createTestApp(undefined, undefined, fetcher);
  await createUser(t.db, { email: 'editor@example.com', role: 'editor' });
  editor = new TestClient(t.app);
  await editor.login('editor@example.com');
});
afterEach(() => t.close());

/** The thumbnail is generated in the background: wait for it to change. */
async function waitThumb(id: number, until: (thumb: string | null) => boolean) {
  for (let i = 0; i < 50; i++) {
    const thumb = (await editor.get(`/api/slides/${id}`)).json().thumbUrl as string | null;
    if (until(thumb)) return thumb;
    await new Promise((r) => setTimeout(r, 20));
  }
  throw new Error('miniatura non aggiornata');
}

describe('miniature delle pagine web', () => {
  it("legge l'immagine di anteprima della pagina in qualsiasi ordine di attributi", () => {
    expect(previewImageOf(pages['https://news.example/']!, 'https://news.example/')).toBe(
      'https://news.example/img/cover.png',
    );
    expect(
      previewImageOf(
        '<meta name="twitter:image" content="https://cdn.example/a.jpg?x=1&amp;y=2">',
        'https://x.example/',
      ),
    ).toBe('https://cdn.example/a.jpg?x=1&y=2');
    expect(
      previewImageOf(
        '<meta property="og:image" content="javascript:alert(1)">',
        'https://x.example/',
      ),
    ).toBeNull();
    expect(previewImageOf('<p>nulla</p>', 'https://x.example/')).toBeNull();
  });

  it("si genera al salvataggio e si toglie quando l'indirizzo cambia", async () => {
    const res = await editor.post('/api/slides', {
      name: 'Notizie',
      type: 'frame',
      config: { url: 'https://news.example/' },
    });
    expect(res.statusCode).toBe(201);
    const id = res.json().id;
    const thumb = await waitThumb(id, (x) => !!x);
    expect(thumb).toMatch(/^\/thumbs\/frames\/.+\.webp$/);
    const file = path.join(t.ctx.config.thumbsDir, thumb!.replace('/thumbs/', ''));
    expect(existsSync(file)).toBe(true);

    await editor.put(`/api/slides/${id}`, {
      name: 'Notizie',
      type: 'frame',
      config: { url: 'https://plain.example/' },
    });
    await waitThumb(id, (x) => x === null);
    expect(existsSync(file)).toBe(false);
  });
});
