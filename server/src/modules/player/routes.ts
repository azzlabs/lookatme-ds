import { WS_CLOSE } from '@lookatme/shared';
import { eq } from 'drizzle-orm';
import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import type { AppContext } from '../../context.js';
import { screens } from '../../db/schema.js';
import { AppError } from '../../lib/errors.js';
import { buildManifest } from './manifest.js';

const keySchema = z.string().regex(/^[A-Za-z0-9_-]{16,64}$/);

/** API del player: autenticate solo dalla chiave pubblica dello schermo, senza sessione. */
export function playerRoutes(app: FastifyInstance, { db, players }: AppContext): void {
  const findScreen = (key: string) => {
    if (!keySchema.safeParse(key).success) return undefined;
    return db.select().from(screens).where(eq(screens.publicKey, key)).get();
  };

  app.get('/api/player/:key/manifest', async (request, reply) => {
    const { key } = z.object({ key: z.string() }).parse(request.params);
    const screen = findScreen(key);
    if (!screen) throw new AppError('NOT_FOUND', 'Schermo non configurato');
    const manifest = buildManifest(db, screen);
    const etag = `"${manifest.version}"`;
    reply.header('ETag', etag).header('Cache-Control', 'no-cache');
    if (request.headers['if-none-match'] === etag) return reply.status(304).send();
    return manifest;
  });

  app.get('/api/ws/player', { websocket: true }, (socket, request) => {
    const { key } = z.object({ key: z.string().default('') }).parse(request.query);
    const screen = findScreen(key);
    if (!screen) {
      socket.close(WS_CLOSE.unknownScreen, 'Schermo non configurato');
      return;
    }
    players.add(socket, screen.id, request.ip);
  });
}
