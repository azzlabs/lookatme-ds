/* LookAtMe-DS — Service Worker del player (vedi specs/06-schermi-player.md#offline).
 *
 * Registrato con scope /play/: controlla solo le pagine del player, mai la dashboard.
 * - pagina del player: prima la rete, poi la copia in cache (avvio senza rete);
 * - script e stili (/assets/, nomi con hash): cache, poi rete;
 * - media e miniature (/media/, /thumbs/, nomi immutabili): cache, poi rete, con supporto
 *   alle richieste Range dei video;
 * - manifest dello schermo: prima la rete, poi l'ultima copia.
 * Il player comunica quali media servono ancora ("keep-media"): gli altri vengono eliminati.
 */
const VERSION = 1;
const SHELL = `lam-shell-v${VERSION}`;
const MEDIA = 'lam-media';
const API = 'lam-api';
const SHELL_KEY = '/play/__shell__';
const NETWORK_TIMEOUT_MS = 5000;

self.addEventListener('install', () => self.skipWaiting());

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) {
        if (key.startsWith('lam-shell-') && key !== SHELL) await caches.delete(key);
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === 'navigate') {
    event.respondWith(shell(req));
  } else if (url.pathname.startsWith('/assets/')) {
    event.respondWith(cacheFirst(req, SHELL));
  } else if (url.pathname.startsWith('/media/') || url.pathname.startsWith('/thumbs/')) {
    event.respondWith(media(req));
  } else if (/^\/api\/player\/[^/]+\/manifest$/.test(url.pathname)) {
    event.respondWith(networkFirst(req, API));
  }
  // Tutto il resto (WebSocket, altre API) va in rete senza passare dalla cache.
});

self.addEventListener('message', (event) => {
  const data = event.data;
  if (data?.type === 'keep-media' && Array.isArray(data.urls) && data.urls.length) {
    event.waitUntil(pruneMedia(new Set(data.urls)));
  }
});

function withTimeout(promise, ms) {
  return Promise.race([
    promise,
    new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), ms)),
  ]);
}

/** Pagina del player: la stessa per tutti gli schermi (la chiave è nell'URL). */
async function shell(req) {
  const cache = await caches.open(SHELL);
  try {
    const res = await withTimeout(fetch(req), NETWORK_TIMEOUT_MS);
    if (res.ok) {
      const previous = await cache.match(SHELL_KEY);
      await cache.put(SHELL_KEY, res.clone());
      if (previous) await pruneAssets(cache, await res.clone().text(), await previous.text());
    }
    return res;
  } catch {
    const cached = await cache.match(SHELL_KEY);
    if (cached) return cached;
    return new Response('Player non disponibile senza rete', {
      status: 503,
      headers: { 'Content-Type': 'text/plain; charset=utf-8' },
    });
  }
}

/** Nuova versione del player: via gli script della versione precedente non più usati. */
async function pruneAssets(cache, html, previousHtml) {
  if (html === previousHtml) return;
  const used = new Set(html.match(/\/assets\/[^"'\s)]+/g) ?? []);
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (p.startsWith('/assets/') && !used.has(p)) await cache.delete(req);
  }
}

async function cacheFirst(req, name) {
  const cache = await caches.open(name);
  const cached = await cache.match(req);
  if (cached) return cached;
  const res = await fetch(req);
  if (res.ok) await cache.put(req, res.clone());
  return res;
}

async function networkFirst(req, name) {
  const cache = await caches.open(name);
  try {
    const res = await withTimeout(fetch(req, { cache: 'no-cache' }), NETWORK_TIMEOUT_MS);
    if (res.ok) await cache.put(req, res.clone());
    return res;
  } catch (err) {
    const cached = await cache.match(req);
    if (cached) return cached;
    throw err;
  }
}

/** Media: file interi in cache; le richieste Range si servono tagliando la copia locale. */
async function media(req) {
  const cache = await caches.open(MEDIA);
  const key = new URL(req.url).pathname;
  let res = await cache.match(key);
  if (!res) {
    try {
      // Si scarica sempre il file intero (senza Range), così può essere messo in cache.
      const full = await fetch(key, { credentials: 'same-origin' });
      if (!full.ok || full.status !== 200) return full;
      await cache.put(key, full.clone());
      res = full;
    } catch {
      return fetch(req);
    }
  }
  const range = req.headers.get('range');
  return range ? sliceRange(res, range) : res;
}

async function sliceRange(res, header) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(header.trim());
  const blob = await res.blob();
  const size = blob.size;
  if (!m)
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  let start = m[1] === '' ? size - Number(m[2]) : Number(m[1]);
  let end = m[1] !== '' && m[2] !== '' ? Number(m[2]) : size - 1;
  start = Math.max(0, start);
  end = Math.min(end, size - 1);
  if (start > end) {
    return new Response(null, { status: 416, headers: { 'Content-Range': `bytes */${size}` } });
  }
  return new Response(blob.slice(start, end + 1), {
    status: 206,
    headers: {
      'Content-Type': res.headers.get('Content-Type') ?? 'application/octet-stream',
      'Content-Range': `bytes ${start}-${end}/${size}`,
      'Content-Length': String(end - start + 1),
      'Accept-Ranges': 'bytes',
    },
  });
}

async function pruneMedia(keep) {
  const cache = await caches.open(MEDIA);
  for (const req of await cache.keys()) {
    const p = new URL(req.url).pathname;
    if (p.startsWith('/media/') && !keep.has(p)) await cache.delete(req);
  }
}
