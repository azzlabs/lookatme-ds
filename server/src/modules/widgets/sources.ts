import {
  dataSourceKey,
  dataSourceParamsSchemas,
  type DataSourceRef,
  type WidgetDataEnvelope,
} from '@lookatme/shared';
import type { FastifyBaseLogger } from 'fastify';
import type { Fetcher } from '../../lib/outbound.js';
import { fetchFeed, fetchWeather, fetchWordPress } from './providers.js';

interface Entry {
  ref: DataSourceRef;
  envelope: WidgetDataEnvelope | null;
  /** Data signature, to send updates only when they change. */
  signature: string;
  inflight: Promise<WidgetDataEnvelope> | null;
  lastAttempt: number;
}

const WEATHER_TTL_MS = 15 * 60_000;
const LOCAL_TTL_MS = 24 * 3600_000;
/** After an error, retry at most every… */
const RETRY_AFTER_ERROR_MS = 2 * 60_000;

/**
 * Widget data sources (see specs/03-server-api.md#widget-data):
 * the server fetches the data once for all screens, caches it and refreshes it
 * only while someone uses it. Players receive it via WebSocket, without polling.
 */
export class DataSourceManager {
  private readonly entries = new Map<string, Entry>();
  private readonly subscriptions = new Map<object, Set<string>>();
  private timer: ReturnType<typeof setInterval> | undefined;
  /** Called when a source's data changes. */
  onUpdate?: (key: string, envelope: WidgetDataEnvelope) => void;

  constructor(
    private readonly deps: {
      fetcher: Fetcher;
      log: FastifyBaseLogger;
      now?: () => number;
      /** Sources internal to the application (e.g. counters), read from the database. */
      local?: (ref: DataSourceRef) => unknown;
    },
  ) {}

  private now() {
    return this.deps.now?.() ?? Date.now();
  }

  start(intervalMs = 30_000): void {
    this.timer = setInterval(() => void this.tick(), intervalMs);
    this.timer.unref();
  }

  stop(): void {
    clearInterval(this.timer);
  }

  private ttl(ref: DataSourceRef): number {
    if (ref.source === 'weather') return WEATHER_TTL_MS;
    // Internal sources are refreshed with `push` when they change: the cache doesn't expire.
    if (ref.source === 'counter') return LOCAL_TTL_MS;
    return Math.max(5, Number(ref.params.refreshMinutes) || 10) * 60_000;
  }

  private async load(ref: DataSourceRef): Promise<unknown> {
    switch (ref.source) {
      case 'weather':
        return fetchWeather(this.deps.fetcher, dataSourceParamsSchemas.weather.parse(ref.params));
      case 'feed':
        return fetchFeed(this.deps.fetcher, dataSourceParamsSchemas.feed.parse(ref.params));
      case 'wordpress':
        return fetchWordPress(
          this.deps.fetcher,
          dataSourceParamsSchemas.wordpress.parse(ref.params),
        );
      case 'counter':
        if (!this.deps.local) throw new Error('Sorgente non disponibile');
        return this.deps.local(ref);
    }
  }

  private entry(ref: DataSourceRef): Entry {
    const key = dataSourceKey(ref);
    let e = this.entries.get(key);
    if (!e) {
      e = { ref, envelope: null, signature: '', inflight: null, lastAttempt: 0 };
      this.entries.set(key, e);
    }
    return e;
  }

  private stale(e: Entry): boolean {
    if (!e.envelope) return true;
    if (e.envelope.error) return this.now() - e.lastAttempt > RETRY_AFTER_ERROR_MS;
    return this.now() - e.envelope.fetchedAt > this.ttl(e.ref);
  }

  /** Fetches (a single request at a time per source) and updates the cache. */
  private refresh(e: Entry): Promise<WidgetDataEnvelope> {
    if (e.inflight) return e.inflight;
    const key = dataSourceKey(e.ref);
    e.lastAttempt = this.now();
    e.inflight = (async () => {
      let envelope: WidgetDataEnvelope;
      try {
        envelope = { data: await this.load(e.ref), fetchedAt: this.now(), error: null };
      } catch (err) {
        const message = (err as Error).message;
        this.deps.log.warn({ source: key, err: message }, 'Sorgente dati non disponibile');
        // If there was valid data we keep showing it, reporting the error.
        envelope = e.envelope?.data
          ? { ...e.envelope, error: message }
          : { data: null, fetchedAt: this.now(), error: message };
      }
      const signature = JSON.stringify([envelope.data, envelope.error]);
      const changed = signature !== e.signature;
      e.envelope = envelope;
      e.signature = signature;
      e.inflight = null;
      if (changed) this.onUpdate?.(key, envelope);
      return envelope;
    })();
    return e.inflight;
  }

  /** A source's data: from the cache if still fresh, otherwise fetched. */
  async get(ref: DataSourceRef): Promise<WidgetDataEnvelope> {
    const e = this.entry(ref);
    if (!this.stale(e) && e.envelope) return e.envelope;
    return this.refresh(e);
  }

  /**
   * The source changed (e.g. a counter advanced): it is reread immediately and, if the data
   * differs, subscribed players receive it.
   */
  async push(ref: DataSourceRef): Promise<void> {
    const e = this.entry(ref);
    if (e.inflight) await e.inflight;
    await this.refresh(e);
  }

  /** Sources used by a subscriber (a connected player); replaces the previous ones. */
  subscribe(subscriber: object, refs: DataSourceRef[]): string[] {
    const keys = refs.map((r) => {
      this.entry(r);
      return dataSourceKey(r);
    });
    this.subscriptions.set(subscriber, new Set(keys));
    return keys;
  }

  unsubscribe(subscriber: object): void {
    this.subscriptions.delete(subscriber);
  }

  isSubscribed(subscriber: object, key: string): boolean {
    return this.subscriptions.get(subscriber)?.has(key) ?? false;
  }

  /** Refreshes expired sources that someone is using; the others are evicted from the cache. */
  async tick(): Promise<void> {
    const used = new Set([...this.subscriptions.values()].flatMap((s) => [...s]));
    const jobs: Promise<unknown>[] = [];
    for (const [key, e] of this.entries) {
      if (!used.has(key)) {
        // Unused sources stay only for their validity time (dashboard previews).
        if (!e.inflight && e.envelope && this.now() - e.envelope.fetchedAt > this.ttl(e.ref))
          this.entries.delete(key);
        continue;
      }
      if (this.stale(e)) jobs.push(this.refresh(e));
    }
    await Promise.all(jobs);
  }
}
