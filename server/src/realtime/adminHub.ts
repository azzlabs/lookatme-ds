import type { AdminServerMessage, DataEntity } from '@lookatme/shared';
import type { WebSocket } from 'ws';

interface Client {
  socket: WebSocket;
  userId: number;
  sessionId: string;
}

/**
 * Connessioni WebSocket della dashboard (`/api/ws/admin`).
 * Il server le usa per notificare modifiche, avanzamento delle importazioni e notifiche.
 */
export class AdminHub {
  private readonly clients = new Set<Client>();
  /** Chiamata a ogni modifica dei dati (il server la usa per aggiornare i player). */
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

  /** Chiude le connessioni di un utente (es. disattivato o uscito). */
  disconnectUser(userId: number): void {
    for (const c of this.clients) {
      if (c.userId === userId) c.socket.close(4001, 'Sessione chiusa');
    }
  }

  /** Chiude le connessioni aperte con una sessione (logout). */
  disconnectSession(sessionId: string): void {
    for (const c of this.clients) {
      if (c.sessionId === sessionId) c.socket.close(4001, 'Sessione chiusa');
    }
  }

  closeAll(): void {
    for (const c of this.clients) c.socket.close(1001, 'Server in arresto');
  }
}
