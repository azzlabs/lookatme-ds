import type { FastifyInstance } from 'fastify';
import type { AppContext } from '../context.js';

export function realtimeRoutes(app: FastifyInstance, { realtime }: AppContext): void {
  /** Dashboard channel: authenticated by the session cookie (loaded by the onRequest hook). */
  app.get('/api/ws/admin', { websocket: true }, (socket, request) => {
    if (!request.user || !request.session) {
      socket.close(4401, 'Accesso richiesto');
      return;
    }
    realtime.add(socket, request.user.id, request.session.id);
  });
}
