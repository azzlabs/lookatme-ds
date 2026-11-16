import type { CounterOperatorState, CounterServerMessage } from '@lookatme/shared';

/** Codici con cui il server chiude la connessione quando il link non vale più. */
const CLOSE_INVALID = new Set([4403, 4404]);

/**
 * WebSocket della pagina dell'operatore: riceve il valore del contatore quando cambia
 * (anche per le chiamate degli altri operatori). Si riconnette da solo.
 */
export class CounterConnection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;

  constructor(
    private readonly token: string,
    private readonly h: {
      onState: (state: CounterOperatorState) => void;
      onConnected: (connected: boolean) => void;
      onInvalid: () => void;
    },
  ) {}

  start(): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(
      `${proto}//${location.host}/api/ws/call?token=${encodeURIComponent(this.token)}`,
    );
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.h.onConnected(true);
    };
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(String(e.data)) as CounterServerMessage;
        if (msg.type === 'state') this.h.onState(msg.state);
      } catch {
        // messaggio non valido: ignorato
      }
    };
    ws.onclose = (e) => {
      this.ws = null;
      this.h.onConnected(false);
      if (this.stopped) return;
      if (CLOSE_INVALID.has(e.code)) {
        this.h.onInvalid();
        return;
      }
      const wait = Math.min(30_000, 1000 * 2 ** this.retry++) * (0.5 + Math.random());
      this.timer = setTimeout(() => this.start(), wait);
    };
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.close(1000);
  }
}
