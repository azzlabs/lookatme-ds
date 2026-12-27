/* LookAtMe-DS — player Service Worker (see specs/06-screens-player.md#offline).
 *
 * Registered with scope /play/: it controls only the player pages, never the dashboard.
 * - player page: network first, then the cached copy (startup without network);
 * - scripts and styles (/assets/, hashed names): cache, then network;
 * - media and thumbnails (/media/, /thumbs/, immutable names): cache, then network, with support
 *   for video Range requests;
 * - screen manifest: network first, then the last copy.
 * The player says which media are still needed ("keep-media"): the others are deleted.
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
  // Everything else (WebSocket, other APIs) goes to the network without touching the cache.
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

/** Player page: the same for all screens (the key is in the URL). */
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

/** New player version: drop the previous version's scripts that are no longer used. */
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

/** Media: whole files cached; Range requests are served by slicing the local copy. */
async function media(req) {
  const cache = await caches.open(MEDIA);
  const key = new URL(req.url).pathname;
  let res = await cache.match(key);
  if (!res) {
    try {
      // Always download the whole file (without Range), so it can be cached.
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
