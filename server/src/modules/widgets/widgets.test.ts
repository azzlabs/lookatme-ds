import type { Manifest, WordPressData } from '@lookatme/shared';
import { describe, expect, it } from 'vitest';
import type { WebSocket } from 'ws';
import {
  createFetcher,
  isPrivateAddress,
  type Fetcher,
  type OutboundResponse,
} from '../../lib/outbound.js';
import { createTestApp, createUser, TestClient } from '../../test/helpers.js';
import { checkFrame, normalizeWpPost, parseFeed } from './providers.js';
import { DataSourceManager } from './sources.js';

const RSS = `<?xml version="1.0"?><rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/"><channel>
<title>Notizie &amp; eventi</title>
<item><title>Primo &#232; arrivato</title><link>https://x.it/1</link><pubDate>Sun, 15 Nov 2026 10:00:00 GMT</pubDate>
<description>&lt;p&gt;Testo &lt;b&gt;in grassetto&lt;/b&gt;&lt;img src="https://x.it/a.jpg"&gt;&lt;/p&gt;</description></item>
<item><title>Secondo</title><link>https://x.it/2</link><media:content url="https://x.it/b.jpg"/></item>
<item><title>Terzo</title></item>
</channel></rss>`;

const ATOM = `<?xml version="1.0"?><feed xmlns="http://www.w3.org/2005/Atom"><title>Blog</title>
<entry><title>Voce</title><link rel="alternate" href="https://b.it/v"/><published>2026-11-14T08:00:00Z</published><summary>Sommario</summary></entry>
</feed>`;

const WP_POST = {
  id: 7,
  date_gmt: '2026-11-12T09:30:00',
  link: 'https://blog.it/nuova-sede',
  title: { rendered: 'Inaugurata la nuova sede &#8211; foto' },
  excerpt: { rendered: '<p>Estratto con <a href="#">link</a> &hellip;</p>' },
  content: { rendered: '<p>Contenuto</p>' },
  _embedded: {
    author: [{ name: 'Mario Rossi' }],
    'wp:featuredmedia': [
      {
        source_url: 'https://blog.it/img.jpg',
        alt_text: 'Sede',
        media_details: {
          width: 1600,
          height: 900,
          sizes: { large: { source_url: 'https://blog.it/img-1024.jpg' } },
        },
      },
    ],
    'wp:term': [
      [{ taxonomy: 'category', name: 'News &amp; Eventi' }],
      [{ taxonomy: 'post_tag', name: 'x' }],
    ],
  },
};

const ok = (body: unknown, headers: Record<string, string> = {}): OutboundResponse => ({
  status: 200,
  url: '',
  headers: new Headers(headers),
  body: typeof body === 'string' ? body : JSON.stringify(body),
});

/** Fake external services: counts requests per URL. */
function fakeFetcher(overrides: Record<string, () => OutboundResponse> = {}) {
  const calls: string[] = [];
  let temperature = 12;
  const fetcher: Fetcher = async (url) => {
    calls.push(url);
    for (const [prefix, fn] of Object.entries(overrides)) if (url.startsWith(prefix)) return fn();
    if (url.startsWith('https://api.open-meteo.com/')) {
      return ok({
        current: {
          temperature_2m: temperature++,
          relative_humidity_2m: 60,
          weather_code: 3,
          wind_speed_10m: 10,
          is_day: 1,
        },
        daily: {
          time: ['2026-11-15'],
          weather_code: [61],
          temperature_2m_max: [15],
          temperature_2m_min: [8],
        },
      });
    }
    if (url.startsWith('https://news.it/rss')) return ok(RSS);
    if (url.startsWith('https://blog.it/wp-json/wp/v2/posts')) return ok([WP_POST]);
    if (url.startsWith('https://blog.it/wp-json/')) return ok({ name: 'Blog &amp; Co' });
    return { status: 404, url, headers: new Headers(), body: '' };
  };
  return { fetcher, calls };
}

describe('richieste esterne', () => {
  it('riconosce gli indirizzi privati e locali', () => {
    for (const ip of [
      '127.0.0.1',
      '10.1.2.3',
      '192.168.1.10',
      '172.20.0.1',
      '169.254.169.254',
      '::1',
      'fd00::1',
      '::ffff:10.0.0.1',
      '0.0.0.0',
    ]) {
      expect(isPrivateAddress(ip), ip).toBe(true);
    }
    for (const ip of ['8.8.8.8', '1.1.1.1', '2a00:1450:4002::1'])
      expect(isPrivateAddress(ip), ip).toBe(false);
  });

  it('rifiuta URL verso reti private e protocolli non http', async () => {
    const fetcher = createFetcher({ allowPrivate: false });
    await expect(fetcher('http://127.0.0.1:3000/api/health')).rejects.toThrow(/not allowed/);
    await expect(fetcher('http://[::1]/')).rejects.toThrow(/not allowed/);
    await expect(fetcher('file:///etc/passwd')).rejects.toThrow(/http and https/);
    // Name that resolves to a local address: blocked at connection time.
    await expect(fetcher('http://localhost:3999/')).rejects.toThrow(/not allowed/);
  });
});

describe('provider', () => {
  it('legge feed RSS e Atom in un formato comune', () => {
    const rss = parseFeed(RSS, 2);
    expect(rss.title).toBe('Notizie & eventi');
    expect(rss.items).toEqual([
      {
        title: 'Primo è arrivato',
        link: 'https://x.it/1',
        date: '2026-11-15T10:00:00.000Z',
        summary: 'Testo in grassetto',
        image: 'https://x.it/a.jpg',
      },
      expect.objectContaining({ title: 'Secondo', image: 'https://x.it/b.jpg' }),
    ]);
    const atom = parseFeed(ATOM, 5);
    expect(atom.items[0]).toMatchObject({
      title: 'Voce',
      link: 'https://b.it/v',
      summary: 'Sommario',
    });
    expect(() => parseFeed('<html><body>no</body></html>', 5)).toThrow(/feed/);
  });

  it('normalizza gli articoli WordPress', () => {
    expect(normalizeWpPost(WP_POST as never)).toEqual({
      id: 7,
      title: 'Inaugurata la nuova sede – foto',
      excerpt: 'Estratto con link …',
      content: 'Contenuto',
      date: '2026-11-12T09:30:00Z',
      author: 'Mario Rossi',
      categories: ['News & Eventi'],
      link: 'https://blog.it/nuova-sede',
      image: {
        url: 'https://blog.it/img.jpg',
        width: 1600,
        height: 900,
        alt: 'Sede',
        sizes: { large: 'https://blog.it/img-1024.jpg' },
      },
    });
  });

  it('verifica se una pagina può stare in un iframe', async () => {
    const { fetcher } = fakeFetcher({
      'https://deny.it': () => ok('', { 'x-frame-options': 'DENY' }),
      'https://csp.it': () =>
        ok('', { 'content-security-policy': "default-src 'self'; frame-ancestors 'self'" }),
      'https://open.it': () => ok('<html></html>'),
    });
    expect((await checkFrame(fetcher, 'https://deny.it')).embeddable).toBe(false);
    expect((await checkFrame(fetcher, 'https://csp.it')).reason).toEqual({
      key: 'frameCheck.frameAncestors',
      params: { sources: "'self'" },
    });
    expect(await checkFrame(fetcher, 'https://open.it')).toMatchObject({
      reachable: true,
      embeddable: true,
    });
    expect(await checkFrame(fetcher, 'https://nessuno.it')).toMatchObject({ reachable: false });
  });
});

describe('gestore delle sorgenti', () => {
  const log = { warn: () => undefined } as never;
  const weather = { source: 'weather' as const, params: { lat: 41.9, lon: 12.5, units: 'metric' } };

  it('una richiesta per tutti, cache fino alla scadenza, aggiornamenti solo se cambiano', async () => {
    let now = 1_000_000;
    const { fetcher, calls } = fakeFetcher();
    const m = new DataSourceManager({ fetcher, log, now: () => now });
    const updates: string[] = [];
    m.onUpdate = (key) => updates.push(key);

    const [a, b] = await Promise.all([m.get(weather), m.get(weather)]);
    expect(calls).toHaveLength(1);
    expect(a).toBe(b);
    expect(updates).toHaveLength(1);

    now += 5 * 60_000;
    await m.get(weather);
    expect(calls).toHaveLength(1); // still valid (15 minutes)

    // Nobody uses it: the tick doesn't refresh it.
    now += 20 * 60_000;
    await m.tick();
    expect(calls).toHaveLength(1);

    // A player uses it: after expiry the tick refreshes it and notifies.
    const player = {};
    m.subscribe(player, [weather]);
    await m.get(weather);
    expect(calls).toHaveLength(2);
    now += 16 * 60_000;
    await m.tick();
    expect(calls).toHaveLength(3);
    expect(updates).toHaveLength(3);
  });

  it('in caso di errore tiene i dati precedenti e segnala il problema', async () => {
    let now = 0;
    let fail = false;
    const { fetcher } = fakeFetcher({
      'https://api.open-meteo.com/': () => {
        if (fail) throw new Error('rete assente');
        return ok({
          current: {
            temperature_2m: 20,
            relative_humidity_2m: 1,
            weather_code: 0,
            wind_speed_10m: 1,
            is_day: 1,
          },
          daily: { time: [], weather_code: [], temperature_2m_max: [], temperature_2m_min: [] },
        });
      },
    });
    const m = new DataSourceManager({ fetcher, log, now: () => now });
    const first = await m.get(weather);
    fail = true;
    now += 16 * 60_000;
    const second = await m.get(weather);
    expect(second.data).toEqual(first.data);
    expect(second.error).toMatch(/rete assente/);
  });
});

describe('integrazione', () => {
  it('manifest con le sorgenti, dati al player via WebSocket, anteprime via REST', async () => {
    const { fetcher, calls } = fakeFetcher();
    const t = await createTestApp('/nonexistent', { refreshDebounceMs: 10 }, fetcher);
    try {
      await createUser(t.db, { email: 'e@example.com', role: 'editor' });
      const editor = new TestClient(t.app);
      await editor.login('e@example.com');

      const wp = (
        await editor.post('/api/slides', {
          name: 'Blog',
          type: 'widget',
          config: {
            widget: 'wordpress',
            props: { siteUrl: 'https://blog.it', mode: 'article', count: 3 },
          },
        })
      ).json();
      const clock = (
        await editor.post('/api/slides', {
          name: 'Ora',
          type: 'widget',
          config: { widget: 'clock' },
        })
      ).json();
      expect(clock.config.props).toMatchObject({ style: 'digital', format: 'HH:mm' });

      const channel = (
        await editor.post('/api/channels', { name: 'C', slug: 'c', layout: 'slideshow' })
      ).json();
      await editor.put(`/api/channels/${channel.id}/items`, {
        items: [{ slideId: wp.id }, { slideId: clock.id }],
      });
      const screen = (
        await editor.post('/api/screens', { name: 'S', slug: 's', defaultChannelId: channel.id })
      ).json();

      const manifest = (
        await t.app.inject({ url: `/api/player/${screen.publicKey}/manifest` })
      ).json() as Manifest;
      const keys = Object.keys(manifest.dataSources);
      expect(keys).toEqual([
        'wordpress:categories=&count=3&refreshMinutes=10&search=&site=https://blog.it',
      ]);

      // The player receives the data right after the welcome, without asking.
      const ws: WebSocket = await t.app.injectWS(`/api/ws/player?key=${screen.publicKey}`);
      const received = new Promise<{ type: string; key: string; data: WordPressData }>((resolve) =>
        ws.on('message', (d) => {
          const msg = JSON.parse(String(d));
          if (msg.type === 'widget:data') resolve(msg);
        }),
      );
      ws.send(
        JSON.stringify({
          type: 'hello',
          playerVersion: 't',
          userAgent: 't',
          viewport: { w: 1, h: 1 },
          manifestVersion: null,
          sentAt: Date.now(),
        }),
      );
      const msg = await received;
      expect(msg.key).toBe(keys[0]);
      expect(msg.data.site.name).toBe('Blog & Co');
      expect(msg.data.posts[0]?.title).toBe('Inaugurata la nuova sede – foto');
      ws.terminate();

      // The dashboard preview uses the same cache: no new request.
      const before = calls.length;
      const rest = await editor.get(
        '/api/widgets/data/wordpress?site=https://blog.it&count=3&categories=&search=&refreshMinutes=10',
      );
      expect(rest.json()).toMatchObject({ error: null, data: { site: { name: 'Blog & Co' } } });
      expect(calls.length).toBe(before);

      const bad = await editor.get('/api/widgets/data/feed?url=file:///etc/passwd');
      expect(bad.statusCode).toBe(400);
    } finally {
      await t.close();
    }
  });
});
