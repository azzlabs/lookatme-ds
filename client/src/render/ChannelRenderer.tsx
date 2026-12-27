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
  /** Current time (on the player: the server's time). */
  now?: () => number;
  /** false = paused (preview): no automatic advance. */
  playing?: boolean;
  preview?: boolean;
  controlRef?: Ref<ChannelControls>;
  onSlideChange?: (item: ManifestItem | null) => void;
  onError?: (err: Error, slideId: number) => void;
  /** What to show if no slide of the channel can be loaded (e.g. without a network). */
  fallback?: React.ReactNode;
}

interface Slot {
  key: number;
  item: ManifestItem;
  /** Copy of slides and media at creation time: a new manifest applies from the next slide. */
  slide: RenderSlideDto;
  media: Record<number, RenderMediaDto>;
  /** Slides included by compositions. */
  slides: Record<number, RenderSlideDto>;
  phase: 'loading' | 'shown' | 'leaving';
}

/** Maximum time to wait for loading before showing the slide anyway. */
const READY_TIMEOUT_MS = 4000;
/** Limit for "until the end" videos of unknown duration. */
const UNTIL_END_MAX_MS = 30 * 60_000;
const RETRY_EMPTY_MS = 30_000;

let slotSeq = 0;

/** Slideshow options (the renderer is used only for that layout). */
const opts = (c: ManifestChannel) => c.layoutOptions as SlideshowOptions;

/** Preloads the images of the next slide. */
function preload(slide: RenderSlideDto | undefined, media: Record<number, RenderMediaDto>) {
  if (!slide || slide.type !== 'image' || !('mediaId' in slide.config)) return;
  const m = media[slide.config.mediaId];
  if (m) new Image().src = m.url;
}

/**
 * Plays a channel in slideshow mode (see specs/07-channels.md#1-slideshow):
 * two overlapping slots, the next slide is loaded before the transition.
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
  // Widgets that become several slides (e.g. one post per slide): virtual items.
  const dataSource = useWidgetDataSource();
  const { channel, slides } = useMemo(() => {
    const e = expandItems(baseChannel.items, baseSlides, dataSource.get);
    return {
      channel: e.items === baseChannel.items ? baseChannel : { ...baseChannel, items: e.items },
      slides: e.slides,
    };
  }, [baseChannel, baseSlides, dataSource]);
  // In the dashboard the data must be requested (on the player it arrives by itself).
  const { request } = dataSource;
  useEffect(() => {
    const used = baseChannel.items.map((i) => baseSlides[i.slideId]).filter((s) => !!s);
    for (const ref of dataSourcesFor(used)) request(ref);
  }, [baseChannel, baseSlides, request]);

  const [slots, setSlots] = useState<Slot[]>([]);
  // All slides fail in a row: show the fallback until one succeeds.
  const [stalled, setStalled] = useState(false);
  const nodes = useRef(new Map<number, HTMLDivElement>());
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const busy = useRef(false);
  const failures = useRef(0);
  const sequencer = useRef(new Sequencer(opts(channel).order));

  // Always up-to-date values for async callbacks (timers, media events).
  const latest = useRef({ channel, slides, media, playing, now, onSlideChange, onError, slots });
  useLayoutEffect(() => {
    latest.current = { channel, slides, media, playing, now, onSlideChange, onError, slots };
  });
  // `show` calls itself from timers: it goes through a ref.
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
      // Empty channel or items not yet valid: try again later.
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

  /** The loading slide is ready (or the time ran out): transition. */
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

      // Preload the next one.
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
        // If they all fail in a row, wait before retrying.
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
  // Start and restart when the channel changes.
  useEffect(() => {
    sequencer.current = new Sequencer(order);
    busy.current = false;
    show('next');
    return () => clearTimeout(timer.current);
  }, [channel.id, order, show]);

  // The channel was empty and now has items: restart immediately.
  const hasItems = channel.items.length > 0;
  useEffect(() => {
    if (hasItems && !latest.current.slots.length && !busy.current) show('next');
  }, [hasItems, show]);

  // Pause / resume.
  useEffect(() => {
    const cur = current();
    if (!playing) clearTimeout(timer.current);
    else if (cur && !busy.current) schedule(cur);
  }, [playing, schedule]);

  useImperativeHandle(controlRef, () => ({ next: () => show('next'), prev: () => show('prev') }), [
    show,
  ]);

  // Loading timeout for the pending slide.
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
        // Above the slides, which stay mounted so they can be retried.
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

/** Slow zoom on images for the whole duration of the slide. */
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
