import type { Manifest, ManifestItem, ScreenCommand, WidgetDataEnvelope } from '@lookatme/shared';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { ChannelControls } from '../render/ChannelRenderer.js';
import { OrientedViewport } from '../render/OrientedViewport.js';
import { ScaledStage } from '../render/ScaledStage.js';
import { ScreenView } from '../render/ScreenView.js';
import { StaticWidgetDataProvider } from '../render/widgets/context.js';
import { PlayerConnection } from './connection.js';
import { PlayerChrome } from './PlayerChrome.js';
import {
  forgetScreen,
  keepOnlyMedia,
  loadManifest,
  loadWidgetData,
  registerServiceWorker,
  saveManifest,
  saveWidgetData,
} from './offline.js';
import { prefetchMedia, resetPrefetch } from './prefetch.js';
import { screenKeyFromPath } from './screenKey.js';
import { setLanguage, t } from '../lib/i18n.js';

type State =
  | { kind: 'loading' }
  | { kind: 'unconfigured' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; manifest: Manifest };

/** Daily page reload time (frees memory on always-on devices). */
const DAILY_RELOAD_HOUR = 4;

async function fetchManifest(key: string): Promise<Manifest | null> {
  const res = await fetch(`/api/player/${encodeURIComponent(key)}/manifest`, {
    headers: { Accept: 'application/json' },
    cache: 'no-cache',
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as Manifest;
}

/** Full-screen player (see specs/06-screens-player.md). */
export function Player() {
  const key = screenKeyFromPath(window.location.pathname);
  const [state, setState] = useState<State>(key ? { kind: 'loading' } : { kind: 'unconfigured' });
  const [connected, setConnected] = useState(false);
  const [identify, setIdentify] = useState(false);
  // Widget data received via WebSocket (stays in memory even without a network).
  const [widgetData, setWidgetData] = useState<Record<string, WidgetDataEnvelope>>(() =>
    key ? loadWidgetData(key) : {},
  );
  const offset = useRef(0);
  const version = useRef<string | null>(null);
  const conn = useRef<PlayerConnection | null>(null);
  const controls = useRef<ChannelControls>(null);
  const loadingManifest = useRef<Promise<void> | null>(null);

  const now = useCallback(() => Date.now() + offset.current, []);

  const load = useCallback(async () => {
    if (!key) return;
    // Several close-together notifications: one download at a time.
    if (loadingManifest.current) return loadingManifest.current;
    loadingManifest.current = (async () => {
      try {
        const manifest = await fetchManifest(key);
        if (!manifest) {
          forgetScreen(key);
          setState({ kind: 'unconfigured' });
          return;
        }
        version.current = manifest.version;
        setLanguage(manifest.language);
        setState({ kind: 'ready', manifest });
        saveManifest(key, manifest);
        keepOnlyMedia(manifest);
        void prefetchMedia(manifest);
      } catch (err) {
        // Without a network we carry on with the manifest we have (including the one saved
        // on the device at the last startup); otherwise we retry.
        const saved = version.current ? null : loadManifest(key);
        if (saved) {
          version.current = saved.version;
          setState({ kind: 'ready', manifest: saved });
        } else {
          setState((s) =>
            s.kind === 'ready' ? s : { kind: 'error', message: (err as Error).message },
          );
        }
        if (!version.current) setTimeout(() => void load(), 10_000);
      } finally {
        loadingManifest.current = null;
      }
    })();
    return loadingManifest.current;
  }, [key]);

  const onCommand = useCallback((command: ScreenCommand) => {
    switch (command) {
      case 'reload':
        location.reload();
        break;
      case 'identify':
        setIdentify(true);
        setTimeout(() => setIdentify(false), 10_000);
        break;
      case 'next':
        controls.current?.next();
        break;
      case 'prev':
        controls.current?.prev();
        break;
    }
  }, []);

  useEffect(() => {
    if (!key) return;
    void load();
    const c = new PlayerConnection(key, {
      onManifestChanged: (v) => {
        if (v !== version.current) void load();
      },
      onCommand,
      onClockOffset: (ms) => {
        offset.current = ms;
      },
      onRevoked: () => {
        version.current = null;
        forgetScreen(key);
        setState({ kind: 'unconfigured' });
      },
      onWidgetData: (k, env) =>
        setWidgetData((d) => ({
          ...d,
          // On error the previous data is kept.
          [k]: env.data == null && d[k]?.data != null ? { ...d[k]!, error: env.error } : env,
        })),
      onConnectionChange: setConnected,
      currentVersion: () => version.current,
    });
    conn.current = c;
    c.start();
    return () => c.stop();
  }, [key, load, onCommand]);

  // Widget data saved on the device: available even after a restart without a network.
  useEffect(() => {
    if (key) saveWidgetData(key, widgetData);
  }, [key, widgetData]);

  // Service Worker: when it takes control the media are downloaded again through it.
  const current = useRef<Manifest | null>(null);
  const readyManifest = state.kind === 'ready' ? state.manifest : null;
  useLayoutEffect(() => {
    current.current = readyManifest;
  }, [readyManifest]);
  useEffect(() => {
    registerServiceWorker(() => {
      const m = current.current;
      if (!m) return;
      resetPrefetch();
      keepOnlyMedia(m);
      void prefetchMedia(m);
    });
  }, []);

  // Daily reload at 4:00 (device time).
  useEffect(() => {
    const next = new Date();
    next.setHours(DAILY_RELOAD_HOUR, 0, 0, 0);
    if (next.getTime() <= Date.now()) next.setDate(next.getDate() + 1);
    const t = setTimeout(() => location.reload(), next.getTime() - Date.now());
    return () => clearTimeout(t);
  }, []);

  const onSlideChange = useCallback((channelId: number | null, item: ManifestItem | null) => {
    conn.current?.send({ type: 'status', channelId, slideId: item?.slideId ?? null });
  }, []);
  const onError = useCallback((err: Error, slideId: number) => {
    conn.current?.send({ type: 'error', message: err.message, slideId });
  }, []);

  if (state.kind === 'loading') return <Message text={t('common.loading')} />;
  if (state.kind === 'unconfigured') {
    return (
      <Message
        text={t('errors.screenNotConfigured')}
        detail={t('player.unconfiguredDetail', { host: location.host })}
      />
    );
  }
  if (state.kind === 'error')
    return <Message text={t('player.serverUnreachable')} detail={t('player.retrying')} />;

  const { manifest } = state;
  return (
    <PlayerChrome>
      <OrientedViewport orientation={manifest.screen.orientation}>
        <ScaledStage
          width={manifest.screen.width}
          height={manifest.screen.height}
          className="h-full w-full"
        >
          <StaticWidgetDataProvider data={widgetData}>
            <ScreenView
              manifest={manifest}
              now={now}
              controlRef={controls}
              onSlideChange={onSlideChange}
              onError={onError}
            />
          </StaticWidgetDataProvider>
          {identify && <IdentifyOverlay manifest={manifest} connected={connected} />}
        </ScaledStage>
      </OrientedViewport>
    </PlayerChrome>
  );
}

function Message({ text, detail }: { text: string; detail?: string }) {
  return (
    <div className="flex h-screen w-screen cursor-none flex-col items-center justify-center gap-3 bg-black px-8 text-center text-white/70">
      <p className="text-3xl font-light">LookAtMe-DS</p>
      <p className="text-lg">{text}</p>
      {detail && <p className="max-w-lg text-sm text-white/40">{detail}</p>}
    </div>
  );
}

/** "Identify" command: the screen's name and location with a prominent frame. */
function IdentifyOverlay({ manifest, connected }: { manifest: Manifest; connected: boolean }) {
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        zIndex: 10,
        border: '24px solid #f6c23e',
        background: 'rgba(0,0,0,0.55)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#fff',
        fontFamily: 'Nunito, system-ui, sans-serif',
        textAlign: 'center',
      }}
    >
      <div style={{ fontSize: 140, fontWeight: 800 }}>{manifest.screen.name}</div>
      {manifest.screen.location && (
        <div style={{ fontSize: 64, marginTop: 16 }}>{manifest.screen.location}</div>
      )}
      <div style={{ fontSize: 36, marginTop: 48, opacity: 0.8 }}>
        {manifest.screen.width} × {manifest.screen.height} ·{' '}
        {connected ? t('player.connected') : t('player.notConnected')}
      </div>
    </div>
  );
}
