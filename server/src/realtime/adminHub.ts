import type { AdminServerMessage, DataEntity } from '@lookatme/shared';
import type { WebSocket } from 'ws';

interface Client {
  socket: WebSocket;
  userId: number;
  sessionId: string;
}

/**
 * Dashboard WebSocket connections (`/api/ws/admin`).
 * The server uses them to notify changes, import progress and notifications.
 */
export class AdminHub {
  private readonly clients = new Set<Client>();
  /** Called on every data change (the server uses it to update the players). */
  onDataChanged?: (entity: DataEntity) => void;

  add(socket: WebSocket, userId: number, sessionId: string): void {
    const client = { socket, userId, sessionId };
    this.clients.add(client);
    socket.on('close', () => this.clients.delete(client));
    socket.on('error', () => this.clients.delete(client));
  }

  get size(): number {
    return this.clients.size;
  }

  broadcast(message: AdminServerMessage): void {
    const data = JSON.stringify(message);
    for (const c of this.clients) {
      if (c.socket.readyState === c.socket.OPEN) c.socket.send(data);
    }
  }

  dataChanged(entity: DataEntity, ids?: number[]): void {
    this.broadcast({ type: 'data:changed', entity, ...(ids ? { ids } : {}) });
    this.onDataChanged?.(entity);
  }

  /** Closes a user's connections (e.g. deactivated or signed out). */
  disconnectUser(userId: number): void {
    for (const c of this.clients) {
      if (c.userId === userId) c.socket.close(4001, 'Session closed');
    }
  }

  /** Closes the connections opened with a session (logout). */
  disconnectSession(sessionId: string): void {
    for (const c of this.clients) {
      if (c.sessionId === sessionId) c.socket.close(4001, 'Session closed');
    }
  }

  closeAll(): void {
    for (const c of this.clients) c.socket.close(1001, 'Server shutting down');
  }
}
