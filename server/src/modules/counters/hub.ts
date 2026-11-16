import type { CounterServerMessage } from '@lookatme/shared';
import type { WebSocket } from 'ws';

/**
 * Pagine degli operatori collegate (`/api/ws/call`): ricevono lo stato del contatore
 * quando cambia, anche per le chiamate fatte da altri operatori. Nessun polling.
 */
export class CounterHub {
  private readonly sockets = new Map<number, Set<WebSocket>>();

  add(counterId: number, socket: WebSocket): void {
    const set = this.sockets.get(counterId) ?? new Set();
    set.add(socket);
    this.sockets.set(counterId, set);
    socket.on('close', () => {
      set.delete(socket);
      if (!set.size) this.sockets.delete(counterId);
    });
    // Le connessioni morte (rete caduta) si chiudono da sole al ping successivo.
    socket.on('pong', () => ((socket as WebSocket & { alive?: boolean }).alive = true));
  }

  send(counterId: number, message: CounterServerMessage): void {
    const data = JSON.stringify(message);
    for (const s of this.sockets.get(counterId) ?? []) {
      if (s.readyState === s.OPEN) s.send(data);
    }
  }

  /** Chiude le connessioni di un contatore (eliminato o token rigenerato). */
  disconnect(counterId: number, code: number, reason: string): void {
    for (const s of this.sockets.get(counterId) ?? []) s.close(code, reason);
    this.sockets.delete(counterId);
  }

  /** Ping periodico: chi non risponde viene chiuso. */
  heartbeat(): void {
    for (const set of this.sockets.values()) {
      for (const s of set) {
        const ws = s as WebSocket & { alive?: boolean };
        if (ws.alive === false) {
          ws.terminate();
          continue;
        }
        ws.alive = false;
        ws.ping();
      }
    }
  }

  closeAll(): void {
    for (const set of this.sockets.values()) for (const s of set) s.close(1001, 'Arresto');
    this.sockets.clear();
  }
}
