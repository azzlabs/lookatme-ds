import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import type { Config } from './config.js';
import { apiNotFoundBody } from './lib/errors.js';

/**
 * File caricati: nomi casuali e immutabili, quindi cache lunghissima.
 * La CSP impedisce l'esecuzione di script se un SVG viene aperto direttamente.
 */
const MEDIA_HEADERS: Record<string, string> = {
  'Cache-Control': 'public, max-age=31536000, immutable',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy':
    "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; media-src 'self'; sandbox",
};

export async function registerMediaFiles(app: FastifyInstance, config: Config): Promise<void> {
  for (const [prefix, root] of [
    ['/media/', config.mediaDir],
    ['/thumbs/', config.thumbsDir],
  ] as const) {
    await app.register(fastifyStatic, {
      root,
      prefix,
      decorateReply: false,
      index: false,
      list: false,
      // Range abilitato di default: necessario per i video.
      setHeaders: (res) => {
        for (const [k, v] of Object.entries(MEDIA_HEADERS)) res.header(k, v);
      },
    });
  }
}

/**
 * Serve il build del client:
 * - /play/*  → play.html (player)
 * - /call/*  → call.html (operatori dei contatori)
 * - /api/*   → 404 JSON
 * - il resto → index.html (SPA dashboard)
 */
export async function registerClient(app: FastifyInstance, distDir: string): Promise<void> {
  const hasClient = existsSync(path.join(distDir, 'index.html'));

  if (hasClient) {
    await app.register(fastifyStatic, { root: distDir, index: false });
    // La radice è una cartella per @fastify/static (risponderebbe 403): serve la dashboard.
    app.get('/', (_request, reply) => reply.type('text/html').sendFile('index.html'));
  } else {
    app.log.warn({ distDir }, 'Build del client non trovato: servo solo le API');
  }

  app.setNotFoundHandler((request, reply) => {
    const url = request.url.split('?')[0] ?? '/';
    const isPage = request.method === 'GET' || request.method === 'HEAD';

    const isFileArea = ['/api', '/media/', '/thumbs/'].some(
      (p) => url === p || url.startsWith(p.endsWith('/') ? p : `${p}/`),
    );
    if (isFileArea || !hasClient || !isPage) {
      return reply.status(404).send(apiNotFoundBody(request.method, url));
    }
    if (url === '/play' || url.startsWith('/play/')) {
      return reply.type('text/html').sendFile('play.html');
    }
    // Pagina degli operatori dei contatori.
    if (url === '/call' || url.startsWith('/call/')) {
      return reply.type('text/html').sendFile('call.html');
    }
    return reply.type('text/html').sendFile('index.html');
  });
}
