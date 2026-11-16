import {
  PLAYER_VERSION,
  WS_CLOSE,
  type PlayerClientMessage,
  type PlayerServerMessage,
  type ScreenCommand,
  type WidgetDataEnvelope,
} from '@lookatme/shared';

export interface ConnectionHandlers {
  /** Il manifest sul server è cambiato (o il player è indietro): va riscaricato. */
  onManifestChanged: (version: string) => void;
  onCommand: (command: ScreenCommand) => void;
  /** Scarto stimato tra orologio del server e del dispositivo (ms). */
  onClockOffset: (offsetMs: number) => void;
  /** Dati aggiornati di una sorgente dei widget. */
  onWidgetData: (key: string, envelope: WidgetDataEnvelope) => void;
  onRevoked: () => void;
  onConnectionChange: (connected: boolean) => void;
  /** Versione del manifest in uso (inviata nel `hello`). */
  currentVersion: () => string | null;
}

/**
 * Connessione WebSocket del player: unico canale in tempo reale con il server.
 * Nessun polling: si riconnette con attese crescenti e casuali (1 s → 60 s).
 */
export class PlayerConnection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private helloSentAt = 0;
  /** Ultimo stato (slide in onda): reinviato a ogni connessione, così non va perso. */
  private lastStatus: PlayerClientMessage | null = null;

  constructor(
    private readonly key: string,
    private readonly h: ConnectionHandlers,
  ) {}

  start(): void {
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    clearTimeout(this.timer);
    this.ws?.close(1000);
  }

  send(msg: PlayerClientMessage): void {
    if (msg.type === 'status') this.lastStatus = msg;
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(msg));
  }

  private connect(): void {
    const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = new WebSocket(
      `${proto}//${location.host}/api/ws/player?key=${encodeURIComponent(this.key)}`,
    );
    this.ws = ws;

    ws.onopen = () => {
      this.retry = 0;
      this.h.onConnectionChange(true);
      this.helloSentAt = Date.now();
      this.send({
        type: 'hello',
        playerVersion: PLAYER_VERSION,
        userAgent: navigator.userAgent,
        viewport: { w: window.innerWidth, h: window.innerHeight },
        manifestVersion: this.h.currentVersion(),
        sentAt: this.helloSentAt,
      });
    };

    ws.onmessage = (e) => {
      let msg: PlayerServerMessage;
      try {
        msg = JSON.parse(String(e.data)) as PlayerServerMessage;
      } catch {
        return;
      }
      switch (msg.type) {
        case 'welcome': {
          // Metà del tempo di andata e ritorno compensa il ritardo di rete.
          const received = Date.now();
          const latency = (received - this.helloSentAt) / 2;
          this.h.onClockOffset(msg.serverTime + latency - received);
          if (msg.manifestVersion && msg.manifestVersion !== this.h.currentVersion()) {
            this.h.onManifestChanged(msg.manifestVersion);
          }
          // Il server accetta lo stato solo dopo il saluto: si rimanda l'ultimo noto.
          if (this.lastStatus) this.send(this.lastStatus);
          break;
        }
        case 'time:sync':
          this.h.onClockOffset(msg.serverTime - Date.now());
          break;
        case 'manifest:updated':
          this.h.onManifestChanged(msg.version);
          break;
        case 'command':
          this.h.onCommand(msg.command);
          break;
        case 'widget:data':
          this.h.onWidgetData(msg.key, {
            data: msg.data,
            fetchedAt: msg.fetchedAt,
            error: msg.error,
          });
          break;
        case 'screen:revoked':
          this.h.onRevoked();
          break;
      }
    };

    ws.onclose = (e) => {
      this.ws = null;
      this.h.onConnectionChange(false);
      if (this.stopped) return;
      if (e.code === WS_CLOSE.unknownScreen || e.code === WS_CLOSE.revoked) {
        this.h.onRevoked();
        return;
      }
      const base = Math.min(60_000, 1000 * 2 ** this.retry++);
      this.timer = setTimeout(() => this.connect(), base * (0.5 + Math.random()));
    };
  }
}
