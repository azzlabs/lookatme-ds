import {
  PLAYER_VERSION,
  WS_CLOSE,
  type PlayerClientMessage,
  type PlayerServerMessage,
  type ScreenCommand,
  type WidgetDataEnvelope,
} from '@lookatme/shared';

export interface ConnectionHandlers {
  /** The manifest on the server changed (or the player is behind): it must be downloaded again. */
  onManifestChanged: (version: string) => void;
  onCommand: (command: ScreenCommand) => void;
  /** Estimated offset between the server's and the device's clock (ms). */
  onClockOffset: (offsetMs: number) => void;
  /** Updated data of a widget source. */
  onWidgetData: (key: string, envelope: WidgetDataEnvelope) => void;
  onRevoked: () => void;
  onConnectionChange: (connected: boolean) => void;
  /** Manifest version in use (sent in the `hello`). */
  currentVersion: () => string | null;
}

/**
 * Player WebSocket connection: the only realtime channel with the server.
 * No polling: it reconnects with increasing, randomized waits (1 s → 60 s).
 */
export class PlayerConnection {
  private ws: WebSocket | null = null;
  private retry = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private stopped = false;
  private helloSentAt = 0;
  /** Last status (slide on air): resent on every connection, so it isn't lost. */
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
          // Half of the round-trip time compensates for the network delay.
          const received = Date.now();
          const latency = (received - this.helloSentAt) / 2;
          this.h.onClockOffset(msg.serverTime + latency - received);
          if (msg.manifestVersion && msg.manifestVersion !== this.h.currentVersion()) {
            this.h.onManifestChanged(msg.manifestVersion);
          }
          // The server accepts the status only after the greeting: resend the last known one.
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
