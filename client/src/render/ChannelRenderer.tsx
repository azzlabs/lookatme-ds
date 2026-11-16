import type {
  SlideshowOptions,
  ManifestChannel,
  ManifestItem,
  RenderMediaDto,
  RenderSlideDto,
} from '@lookatme/shared';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type Ref,
} from 'react';
import { SlideRenderer } from './SlideRenderer.js';
import { playableItems, Sequencer } from './sequence.js';
import { runTransition } from './transitions.js';
import { useWidgetDataSource } from './widgets/state.js';
import { dataSourcesFor, expandItems } from './widgets/expand.js';

export interface ChannelControls {
  next: () => void;
  prev: () => void;
}

export interface ChannelRendererProps {
  channel: ManifestChannel;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  /** Ora corrente (sul player: ora del server). */
  now?: () => number;
  /** false = in pausa (anteprima): nessun avanzamento automatico. */
  playing?: boolean;
  preview?: boolean;
  controlRef?: Ref<ChannelControls>;
  onSlideChange?: (item: ManifestItem | null) => void;
  onError?: (err: Error, slideId: number) => void;
  /** Cosa mostrare se nessuna slide del canale si riesce a caricare (es. senza rete). */
  fallback?: React.ReactNode;
}

interface Slot {
  key: number;
  item: ManifestItem;
  /** Copia di slide e media al momento della creazione: un nuovo manifest vale dalla slide successiva. */
  slide: RenderSlideDto;
  media: Record<number, RenderMediaDto>;
  /** Slide incluse dalle composizioni. */
  slides: Record<number, RenderSlideDto>;
  phase: 'loading' | 'shown' | 'leaving';
}

/** Tempo massimo di attesa del caricamento prima di mostrare comunque la slide. */
const READY_TIMEOUT_MS = 4000;
/** Limite per i video "fino alla fine" di durata ignota. */
const UNTIL_END_MAX_MS = 30 * 60_000;
const RETRY_EMPTY_MS = 30_000;

let slotSeq = 0;

/** Opzioni dello slideshow (il renderer si usa solo per quel layout). */
const opts = (c: ManifestChannel) => c.layoutOptions as SlideshowOptions;

/** Precarica le immagini della slide successiva. */
function preload(slide: RenderSlideDto | undefined, media: Record<number, RenderMediaDto>) {
  if (!slide || slide.type !== 'image' || !('mediaId' in slide.config)) return;
  const m = media[slide.config.mediaId];
  if (m) new Image().src = m.url;
}

/**
 * Riproduce un canale in modalità slideshow (vedi specs/07-canali.md#1-slideshow):
 * due slot sovrapposti, la slide successiva viene caricata prima della transizione.
 */
export function ChannelRenderer({
  channel: baseChannel,
  slides: baseSlides,
  media,
  now = Date.now,
  playing = true,
  preview,
  controlRef,
  onSlideChange,
  onError,
  fallback,
}: ChannelRendererProps) {
  // Widget che diventano più slide (es. un articolo per slide): elementi virtuali.
  const dataSource = useWidgetDataSource();
  const { channel, slides } = useMemo(() => {
    const e = expandItems(baseChannel.items, baseSlides, dataSource.get);
    return {
      channel: e.items === baseChannel.items ? baseChannel : { ...baseChannel, items: e.items },
      slides: e.slides,
    };
  }, [baseChannel, baseSlides, dataSource]);
  // In dashboard i dati vanno chiesti (sul player arrivano da soli).
  const { request } = dataSource;
  useEffect(() => {
    const used = baseChannel.items.map((i) => baseSlides[i.slideId]).filter((s) => !!s);
    for (const ref of dataSourcesFor(used)) request(ref);
  }, [baseChannel, baseSlides, request]);

  const [slots, setSlots] = useState<Slot[]>([]);
  // Tutte le slide falliscono di fila: si mostra il fallback finché una non riesce.
  const [stalled, setStalled] = useState(false);
  const nodes = useRef(new Map<number, HTMLDivElement>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const failures = useRef(0);
  const sequencer = useRef(new Sequencer(opts(channel).order));

  // Valori sempre aggiornati per i callback asincroni (timer, eventi dei media).
  const latest = useRef({ channel, slides, media, playing, now, onSlideChange, onError, slots });
  useLayoutEffect(() => {
    latest.current = { channel, slides, media, playing, now, onSlideChange, onError, slots };
  });
  // `show` richiama sé stessa dai timer: passa da un ref.
  const showRef = useRef<(direction: 'next' | 'prev') => void>(() => undefined);

  const current = () => latest.current.slots.find((s) => s.phase === 'shown') ?? null;

  const show = useCallback((direction: 'next' | 'prev') => {
    clearTimeout(timer.current);
    if (busy.current) return;
    const { channel: ch, slides: sl, media: md, now: nowFn } = latest.current;
    const playable = playableItems(ch.items, nowFn(), (id) => !!sl[id]);
    const cur = current();
    const item =
      direction === 'next'
        ? sequencer.current.next(playable, cur?.item.itemId ?? null)
        : sequencer.current.prev(playable, cur?.item.itemId ?? null);

    if (!item) {
      setSlots([]);
      latest.current.onSlideChange?.(null);
      // Canale vuoto o elementi non ancora validi: si riprova più tardi.
      timer.current = setTimeout(() => showRef.current('next'), RETRY_EMPTY_MS);
      return;
    }
    busy.current = true;
    const slot: Slot = {
      key: ++slotSeq,
      item,
      slide: sl[item.slideId]!,
      media: md,
      slides: sl,
      phase: 'loading',
    };
    setSlots((list) => [...list.filter((s) => s.phase === 'shown'), slot]);
  }, []);
  useLayoutEffect(() => {
    showRef.current = show;
  }, [show]);

  const schedule = useCallback(
    (slot: Slot) => {
      clearTimeout(timer.current);
      if (!latest.current.playing) return;
      const ms = slot.item.untilEnd
        ? Math.max(slot.item.durationMs, UNTIL_END_MAX_MS)
        : slot.item.durationMs;
      timer.current = setTimeout(() => show('next'), ms);
    },
    [show],
  );

  /** La slide in caricamento è pronta (o il tempo è scaduto): transizione. */
  const reveal = useCallback(
    async (key: number) => {
      const slot = latest.current.slots.find((s) => s.key === key && s.phase === 'loading');
      if (!slot) return;
      const prev = current();
      const enterEl = nodes.current.get(key);
      const leaveEl = prev ? (nodes.current.get(prev.key) ?? null) : null;
      setSlots((list) =>
        list.map((s) =>
          s.key === key
            ? { ...s, phase: 'shown' }
            : s.key === prev?.key
              ? { ...s, phase: 'leaving' }
              : s,
        ),
      );
      failures.current = 0;
      setStalled(false);
      latest.current.onSlideChange?.(slot.item);
      schedule(slot);

      const { transition, transitionMs, easing } = opts(latest.current.channel);
      if (enterEl) {
        await runTransition(
          prev ? transition : 'fade',
          enterEl,
          leaveEl,
          prev ? transitionMs : Math.min(transitionMs, 500),
          easing,
        );
      }
      setSlots((list) => list.filter((s) => s.phase !== 'leaving'));
      busy.current = false;

      // Precarica la prossima.
      const { channel: ch, slides: sl, media: md, now: nowFn } = latest.current;
      const upcoming = playableItems(ch.items, nowFn(), (id) => !!sl[id]);
      const idx = upcoming.findIndex((i) => i.itemId === slot.item.itemId);
      const nextItem = upcoming[(idx + 1) % Math.max(upcoming.length, 1)];
      if (nextItem) preload(sl[nextItem.slideId], md);
    },
    [schedule],
  );

  const fail = useCallback(
    (key: number, err: Error) => {
      const slot = latest.current.slots.find((s) => s.key === key);
      if (!slot) return;
      latest.current.onError?.(err, slot.item.slideId);
      failures.current++;
      const playableCount = latest.current.channel.items.length || 1;
      if (slot.phase === 'loading') {
        setSlots((list) => list.filter((s) => s.key !== key));
        busy.current = false;
        // Se falliscono tutte di fila si aspetta prima di riprovare.
        if (failures.current >= playableCount) {
          setStalled(true);
          timer.current = setTimeout(() => showRef.current('next'), RETRY_EMPTY_MS);
        } else show('next');
      } else if (slot.phase === 'shown') {
        show('next');
      }
    },
    [show],
  );

  const order = opts(channel).order;
  // Avvio e riavvio quando cambia il canale.
  useEffect(() => {
    sequencer.current = new Sequencer(order);
    busy.current = false;
    show('next');
    return () => clearTimeout(timer.current);
  }, [channel.id, order, show]);

  // Il canale era vuoto e ora ha elementi: si riparte subito.
  const hasItems = channel.items.length > 0;
  useEffect(() => {
    if (hasItems && !latest.current.slots.length && !busy.current) show('next');
  }, [hasItems, show]);

  // Pausa / ripresa.
  useEffect(() => {
    const cur = current();
    if (!playing) clearTimeout(timer.current);
    else if (cur && !busy.current) schedule(cur);
  }, [playing, schedule]);

  useImperativeHandle(controlRef, () => ({ next: () => show('next'), prev: () => show('prev') }), [
    show,
  ]);

  // Timeout di caricamento per la slide in attesa.
  const loading = slots.find((s) => s.phase === 'loading');
  useEffect(() => {
    if (!loading) return;
    const t = setTimeout(() => void reveal(loading.key), READY_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, [loading, reveal]);

  const { kenBurns, showProgress } = opts(channel);

  return (
    <div
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: channel.background }}
    >
      {slots.map((slot) => {
        const active = slot.phase !== 'loading';
        return (
          <div
            key={slot.key}
            ref={(el) => {
              if (el) nodes.current.set(slot.key, el);
              else nodes.current.delete(slot.key);
            }}
            style={{
              position: 'absolute',
              inset: 0,
              overflow: 'hidden',
              visibility: active ? 'visible' : 'hidden',
              zIndex: slot.phase === 'shown' ? 2 : 1,
              willChange: 'transform, opacity',
            }}
          >
            <KenBurns
              enabled={kenBurns && slot.slide.type === 'image' && active}
              durationMs={slot.item.durationMs}
            >
              <SlideRenderer
                slide={slot.slide}
                media={slot.media}
                slides={slot.slides}
                active={slot.phase === 'shown'}
                preview={preview}
                onReady={() => void reveal(slot.key)}
                onEnded={() => {
                  if (slot.item.untilEnd && latest.current.playing) show('next');
                }}
                onError={(err) => fail(slot.key, err)}
              />
            </KenBurns>
          </div>
        );
      })}
      {stalled && fallback && !slots.some((s) => s.phase === 'shown') && (
        // Sopra le slide, che restano montate per poter riprovare a caricarle.
        <div style={{ position: 'absolute', inset: 0, zIndex: 4 }}>{fallback}</div>
      )}
      {showProgress &&
        slots
          .filter((s) => s.phase === 'shown')
          .map((s) => (
            <ProgressLine key={s.key} durationMs={s.item.durationMs} running={playing} />
          ))}
    </div>
  );
}

/** Zoom lento sulle immagini per tutta la durata della slide. */
function KenBurns({
  enabled,
  durationMs,
  children,
}: {
  enabled: boolean;
  durationMs: number;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!enabled || !el || typeof el.animate !== 'function') return;
    const a = el.animate(
      [
        { transform: 'scale(1) translate(0, 0)' },
        { transform: 'scale(1.12) translate(-1.5%, -1%)' },
      ],
      { duration: durationMs + 1500, easing: 'linear', fill: 'forwards' },
    );
    return () => a.cancel();
  }, [enabled, durationMs]);
  return (
    <div ref={ref} style={{ position: 'absolute', inset: 0 }}>
      {children}
    </div>
  );
}

function ProgressLine({ durationMs, running }: { durationMs: number; running: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const anim = useRef<Animation | null>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof el.animate !== 'function') return;
    anim.current = el.animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], {
      duration: durationMs,
      easing: 'linear',
      fill: 'forwards',
    });
    return () => anim.current?.cancel();
  }, [durationMs]);
  useEffect(() => {
    if (running) anim.current?.play();
    else anim.current?.pause();
  }, [running]);
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        height: 8,
        zIndex: 3,
        background: 'rgba(255,255,255,0.75)',
        transformOrigin: '0 50%',
        transform: 'scaleX(0)',
      }}
    />
  );
}
