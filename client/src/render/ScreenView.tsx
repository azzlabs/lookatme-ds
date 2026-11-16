import { activeChannel, type Manifest, type ManifestItem } from '@lookatme/shared';
import { useEffect, useMemo, useState, type Ref } from 'react';
import type { ChannelControls } from './ChannelRenderer.js';
import { ChannelView } from './ChannelView.js';
import { RenderEnvProvider } from './widgets/context.js';
import { realId } from './widgets/expand.js';

/** Ricontrollo della programmazione almeno ogni minuto (rete di sicurezza). */
const MAX_CHECK_MS = 60_000;

/**
 * Ciò che uno schermo mostra: il canale in onda secondo la programmazione (o il predefinito),
 * oppure una schermata neutra con nome e orologio se non c'è nulla da mostrare.
 * La scelta avviene sul dispositivo, quindi i cambi di canale avvengono anche senza rete.
 * Usato dal player e dall'anteprima degli schermi in dashboard.
 */
export function ScreenView({
  manifest,
  now = Date.now,
  playing = true,
  preview,
  controlRef,
  onSlideChange,
  onError,
}: {
  manifest: Manifest;
  now?: () => number;
  playing?: boolean;
  preview?: boolean;
  controlRef?: Ref<ChannelControls>;
  onSlideChange?: (channelId: number | null, item: ManifestItem | null) => void;
  onError?: (err: Error, slideId: number) => void;
}) {
  // Istante di valutazione: aggiornato al prossimo cambio previsto e a ogni nuovo manifest.
  const [time, setTime] = useState(() => now());
  const [lastManifest, setLastManifest] = useState(manifest);
  if (manifest !== lastManifest) {
    setLastManifest(manifest);
    setTime(now());
  }
  const { channelId, until } = activeChannel(manifest, time);
  useEffect(() => {
    const t = setTimeout(
      () => setTime(now()),
      Math.max(250, Math.min(until - now(), MAX_CHECK_MS)),
    );
    return () => clearTimeout(t);
  }, [until, time, now]);

  const env = useMemo(() => ({ now, timezone: manifest.timezone }), [now, manifest.timezone]);
  const channel = channelId !== null ? manifest.channels[channelId] : undefined;
  const empty = !channel || channel.items.length === 0;

  useEffect(() => {
    if (empty) onSlideChange?.(channelId, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [empty, channelId]);

  if (!channel || empty) {
    return <IdleScreen name={manifest.screen.name} timezone={manifest.timezone} now={now} />;
  }
  return (
    <RenderEnvProvider value={env}>
      <ChannelView
        key={`${channel.id}-${channel.layout}`}
        channel={channel}
        slides={manifest.slides}
        media={manifest.media}
        now={now}
        playing={playing}
        preview={preview}
        controlRef={controlRef}
        // Gli elementi espansi dei widget hanno id virtuali: fuori si usano quelli reali.
        onSlideChange={(item) =>
          onSlideChange?.(
            channel.id,
            item && { ...item, itemId: realId(item.itemId), slideId: realId(item.slideId) },
          )
        }
        onError={(err, slideId) => onError?.(err, realId(slideId))}
        fallback={<IdleScreen name={manifest.screen.name} timezone={manifest.timezone} now={now} />}
      />
    </RenderEnvProvider>
  );
}

/** Nessun contenuto programmato: nome dello schermo e orologio, discreti. */
export function IdleScreen({
  name,
  timezone,
  now,
}: {
  name: string;
  timezone: string;
  now: () => number;
}) {
  const [time, setTime] = useState(() => now());
  useEffect(() => {
    const t = setInterval(() => setTime(now()), 1000);
    return () => clearInterval(t);
  }, [now]);
  const fmt = (opts: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat('it-IT', { timeZone: timezone, ...opts }).format(time);
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        background: '#111218',
        color: 'rgba(255,255,255,0.75)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        fontFamily: 'Nunito, system-ui, sans-serif',
      }}
    >
      <div style={{ fontSize: 220, fontWeight: 200, lineHeight: 1 }}>
        {fmt({ hour: '2-digit', minute: '2-digit' })}
      </div>
      <div style={{ fontSize: 56, marginTop: 24 }}>
        {capitalize(fmt({ weekday: 'long', day: 'numeric', month: 'long' }))}
      </div>
      <div style={{ fontSize: 32, marginTop: 64, color: 'rgba(255,255,255,0.35)' }}>
        {name} · Nessun contenuto programmato
      </div>
    </div>
  );
}

/** Solo la prima lettera maiuscola: "domenica 15 novembre" → "Domenica 15 novembre". */
const capitalize = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
