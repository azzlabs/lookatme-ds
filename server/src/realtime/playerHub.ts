import {
  type Manifest,
  type WidgetDataEnvelope,
  PLAYER_VERSION,
  WS_CLOSE,
  type PlayerClientMessage,
  type PlayerServerMessage,
  type ScreenCommand,
} from '@lookatme/shared';
import { eq, inArray } from 'drizzle-orm';
import type { FastifyBaseLogger } from 'fastify';
import type { WebSocket } from 'ws';
import type { Db } from '../db/index.js';
import { screens } from '../db/schema.js';
import { buildManifest } from '../modules/player/manifest.js';
import type { AdminHub } from './adminHub.js';
import type { DataSourceManager } from '../modules/widgets/sources.js';

interface Conn {
  socket: WebSocket;
  screenId: number;
  alive: boolean;
  /** Ultima versione del manifest che il player conosce (null finché non manda `hello`). */
  lastVersion: string | null;
  greeted: boolean;
}

export interface PlayerHubOptions {
  pingIntervalMs?: number;
  timeSyncIntervalMs?: number;
  offlineNotifyMs?: number;
  refreshDebounceMs?: number;
}

const MAX_ERRORS = 10;
const LAST_SEEN_RESOLUTION_MS = 60_000;

/**
 * Connessioni WebSocket dei player (`/api/ws/player`).
 * Presenza tramite ping-pong, aggiornamenti del manifest, comandi, ora del server.
 * Nessun polling: il player chiede il manifest via REST solo quando gli viene detto.
 */
export class PlayerHub {
  private readonly conns = new Set<Conn>();
  private readonly status = new Map<number, { channelId: number | null; slideId: number | null }>();
  private readonly errors = new Map<number, { at: number; message: string; slideId?: number }[]>();
  private readonly lastSeenWritten = new Map<number, number>();
  private readonly offlineTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private timers: ReturnType<typeof setInterval>[] = [];
  private refreshTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly opts: Required<PlayerHubOptions>;

  constructor(
    private readonly deps: {
      db: Db;
      admin: AdminHub;
      log: FastifyBaseLogger;
      sources: DataSourceManager;
    },
    opts: PlayerHubOptions = {},
  ) {
    // Dati di una sorgente cambiati: vanno ai soli player che la usano.
    deps.sources.onUpdate = (key, envelope) => {
      for (const c of this.conns) {
        if (deps.sources.isSubscribed(c, key)) this.sendData(c, key, envelope);
      }
    };
    this.opts = {
      pingIntervalMs: 30_000,
      timeSyncIntervalMs: 6 * 3600_000,
      offlineNotifyMs: 10 * 60_000,
      refreshDebounceMs: 1000,
      ...opts,
    };
  }

  start(): void {
    this.timers.push(
      setInterval(() => this.pingAll(), this.opts.pingIntervalMs),
      setInterval(
        () => this.broadcast({ type: 'time:sync', serverTime: Date.now() }),
        this.opts.timeSyncIntervalMs,
      ),
    );
    for (const t of this.timers) t.unref();
  }

  stop(): void {
    for (const t of this.timers) clearInterval(t);
    this.timers = [];
    clearTimeout(this.refreshTimer);
    for (const t of this.offlineTimers.values()) clearTimeout(t);
    this.offlineTimers.clear();
    for (const c of this.conns) c.socket.close(1001, 'Server in arresto');
  }

  // ── Connessioni ───────────────────────────────────────────────────────────

  add(socket: WebSocket, screenId: number, ip: string): void {
    const conn: Conn = { socket, screenId, alive: true, lastVersion: null, greeted: false };
    const wasOnline = this.isOnline(screenId);
    this.conns.add(conn);
    clearTimeout(this.offlineTimers.get(screenId));
    this.offlineTimers.delete(screenId);

    socket.on('pong', () => {
      conn.alive = true;
      this.touch(screenId);
    });
    socket.on('message', (data) => {
      try {
        this.onMessage(conn, JSON.parse(String(data)) as PlayerClientMessage, ip);
      } catch {
        // messaggio non valido: ignorato
      }
    });
    const drop = () => {
      if (!this.conns.delete(conn)) return;
      this.deps.sources.unsubscribe(conn);
      if (!this.isOnline(screenId)) this.onOffline(screenId);
    };
    socket.on('close', drop);
    socket.on('error', drop);

    this.touch(screenId, true);
    if (!wasOnline) this.emitStatus(screenId);
  }

  private onMessage(conn: Conn, msg: PlayerClientMessage, ip: string): void {
    const { db } = this.deps;
    switch (msg.type) {
      case 'hello': {
        db.update(screens)
          .set({
            lastIp: ip,
            playerInfo: {
              playerVersion: String(msg.playerVersion ?? '').slice(0, 20) || PLAYER_VERSION,
              userAgent: String(msg.userAgent ?? '').slice(0, 500),
              viewport: { w: Number(msg.viewport?.w) || 0, h: Number(msg.viewport?.h) || 0 },
            },
          })
          .where(eq(screens.id, conn.screenId))
          .run();
        const manifest = this.currentManifest(conn.screenId);
        conn.lastVersion = manifest?.version ?? null;
        conn.greeted = true;
        this.send(conn, {
          type: 'welcome',
          serverTime: Date.now(),
          manifestVersion: manifest?.version ?? '',
        });
        if (manifest) this.syncSources(conn, manifest);
        this.deps.admin.dataChanged('screens', [conn.screenId]);
        break;
      }
      case 'status':
        this.status.set(conn.screenId, {
          channelId: typeof msg.channelId === 'number' ? msg.channelId : null,
          slideId: typeof msg.slideId === 'number' ? msg.slideId : null,
        });
        this.touch(conn.screenId);
        this.emitStatus(conn.screenId);
        break;
      case 'error': {
        const list = this.errors.get(conn.screenId) ?? [];
        list.unshift({
          at: Date.now(),
          message: String(msg.message ?? '').slice(0, 500),
          ...(typeof msg.slideId === 'number' ? { slideId: msg.slideId } : {}),
        });
        this.errors.set(conn.screenId, list.slice(0, MAX_ERRORS));
        break;
      }
    }
  }

  private onOffline(screenId: number): void {
    this.status.delete(screenId);
    this.emitStatus(screenId);
    const timer = setTimeout(() => {
      this.offlineTimers.delete(screenId);
      if (this.isOnline(screenId)) return;
      const row = this.deps.db
        .select({ name: screens.name })
        .from(screens)
        .where(eq(screens.id, screenId))
        .get();
      if (!row) return;
      const minutes = Math.round(this.opts.offlineNotifyMs / 60_000);
      this.deps.admin.broadcast({
        type: 'notification',
        level: 'warning',
        message: `Lo schermo "${row.name}" è offline da ${minutes} minuti`,
        link: `/admin/screens/${screenId}`,
      });
    }, this.opts.offlineNotifyMs);
    timer.unref();
    this.offlineTimers.set(screenId, timer);
  }

  /** Aggiorna last_seen_at al massimo una volta al minuto per schermo. */
  private touch(screenId: number, force = false): void {
    const now = Date.now();
    const last = this.lastSeenWritten.get(screenId) ?? 0;
    if (!force && now - last < LAST_SEEN_RESOLUTION_MS) return;
    this.lastSeenWritten.set(screenId, now);
    this.deps.db.update(screens).set({ lastSeenAt: now }).where(eq(screens.id, screenId)).run();
  }

  private pingAll(): void {
    for (const c of this.conns) {
      if (!c.alive) {
        c.socket.terminate();
        continue;
      }
      c.alive = false;
      c.socket.ping();
    }
  }

  private send(conn: Conn, msg: PlayerServerMessage): void {
    if (conn.socket.readyState === conn.socket.OPEN) conn.socket.send(JSON.stringify(msg));
  }

  private broadcast(msg: PlayerServerMessage): void {
    for (const c of this.conns) this.send(c, msg);
  }

  private emitStatus(screenId: number): void {
    const row = this.deps.db
      .select({ lastSeenAt: screens.lastSeenAt })
      .from(screens)
      .where(eq(screens.id, screenId))
      .get();
    const s = this.status.get(screenId);
    this.deps.admin.broadcast({
      type: 'screen:status',
      screenId,
      online: this.isOnline(screenId),
      lastSeenAt: row?.lastSeenAt ?? null,
      channelId: s?.channelId ?? null,
      slideId: s?.slideId ?? null,
    });
  }

  // ── Stato per la dashboard ────────────────────────────────────────────────

  isOnline(screenId: number): boolean {
    for (const c of this.conns) if (c.screenId === screenId) return true;
    return false;
  }

  onlineIds(): number[] {
    return [...new Set([...this.conns].map((c) => c.screenId))];
  }

  currentStatus(screenId: number) {
    return this.isOnline(screenId) ? (this.status.get(screenId) ?? null) : null;
  }

  recentErrors(screenId: number) {
    return this.errors.get(screenId) ?? [];
  }

  // ── Comandi e aggiornamenti ───────────────────────────────────────────────

  /** Invia un comando a tutti i player di uno schermo; restituisce quanti lo hanno ricevuto. */
  command(screenId: number, command: ScreenCommand): number {
    let n = 0;
    for (const c of this.conns) {
      if (c.screenId !== screenId) continue;
      this.send(c, { type: 'command', command });
      n++;
    }
    return n;
  }

  /** Chiave rigenerata o schermo eliminato: i player tornano a "non configurato". */
  revoke(screenId: number): void {
    for (const c of this.conns) {
      if (c.screenId !== screenId) continue;
      this.send(c, { type: 'screen:revoked' });
      c.socket.close(WS_CLOSE.revoked, 'Schermo revocato');
    }
  }

  private currentManifest(screenId: number): Manifest | null {
    const row = this.deps.db.select().from(screens).where(eq(screens.id, screenId)).get();
    return row ? buildManifest(this.deps.db, row) : null;
  }

  private sendData(conn: Conn, key: string, env: WidgetDataEnvelope): void {
    this.send(conn, {
      type: 'widget:data',
      key,
      data: env.data,
      fetchedAt: env.fetchedAt,
      error: env.error,
    });
  }

  /** Iscrive il player alle sorgenti dei suoi widget e gli manda subito i dati disponibili. */
  private syncSources(conn: Conn, manifest: Manifest): void {
    const refs = Object.values(manifest.dataSources);
    const keys = this.deps.sources.subscribe(conn, refs);
    refs.forEach((ref, i) => {
      this.deps.sources
        .get(ref)
        .then((env) => {
          if (this.conns.has(conn) && this.deps.sources.isSubscribed(conn, keys[i]!))
            this.sendData(conn, keys[i]!, env);
        })
        .catch(() => undefined);
    });
  }

  /** Contenuti cambiati: ricalcola i manifest (raggruppando le modifiche ravvicinate). */
  scheduleRefresh(): void {
    clearTimeout(this.refreshTimer);
    this.refreshTimer = setTimeout(() => this.refresh(), this.opts.refreshDebounceMs);
    this.refreshTimer.unref();
  }

  /** Avvisa i player il cui manifest è cambiato rispetto all'ultima versione nota. */
  refresh(): void {
    const ids = this.onlineIds();
    if (!ids.length) return;
    const rows = this.deps.db.select().from(screens).where(inArray(screens.id, ids)).all();
    const manifests = new Map(rows.map((r) => [r.id, buildManifest(this.deps.db, r)]));
    for (const c of this.conns) {
      const manifest = manifests.get(c.screenId);
      const version = manifest?.version;
      // Prima di `hello` il player non conosce ancora la versione: la riceverà nel `welcome`.
      if (!c.greeted || !manifest || version === c.lastVersion) continue;
      c.lastVersion = version!;
      this.send(c, { type: 'manifest:updated', version: version! });
      this.syncSources(c, manifest);
    }
  }
}
