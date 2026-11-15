import { existsSync } from 'node:fs';
import path from 'node:path';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { apiNotFoundBody } from './lib/errors.js';

/**
 * Serve il build del client:
 * - /play/*  → play.html (player)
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

    if (url === '/api' || url.startsWith('/api/') || !hasClient || !isPage) {
      return reply.status(404).send(apiNotFoundBody(request.method, url));
    }
    if (url === '/play' || url.startsWith('/play/')) {
      return reply.type('text/html').sendFile('play.html');
    }
    return reply.type('text/html').sendFile('index.html');
  });
}
