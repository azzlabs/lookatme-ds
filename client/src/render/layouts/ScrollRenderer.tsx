import type { ManifestItem, RenderMediaDto, RenderSlideDto, ScrollOptions } from '@lookatme/shared';
import { useEffect, useImperativeHandle, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { ChannelRendererProps } from '../ChannelRenderer.js';
import { SlideRenderer } from '../SlideRenderer.js';
import { useBoxSize } from '../widgets/state.js';
import {
  advanceStrip,
  cellSlide,
  itemAt,
  slideAspect,
  stripLayout,
  usePlayable,
} from './common.js';

/**
 * Layout "scroll" (vedi specs/07-canali.md#2-scroll): le slide in una striscia che scorre
 * in continuo. La striscia è ripetuta quanto basta a riempire l'area senza salti.
 */
export function ScrollRenderer({
  channel,
  slides,
  media,
  now = Date.now,
  playing = true,
  preview,
  controlRef,
  onSlideChange,
  onError,
}: ChannelRendererProps) {
  const o = channel.layoutOptions as ScrollOptions;
  const vertical = o.direction === 'up' || o.direction === 'down';
  const reverse = o.direction === 'down' || o.direction === 'right';
  const [boxRef, { w, h }] = useBoxSize<HTMLDivElement>();
  const items = usePlayable(channel.items, slides, now);

  // Lunghezza di ogni elemento lungo la direzione di scorrimento.
  const lengths = useMemo(
    () =>
      items.map((i) => {
        if (o.itemSize === 'fixed') return o.itemSizePx;
        const aspect = slideAspect(slides[i.slideId], media) ?? (w && h ? w / h : 16 / 9);
        return Math.max(20, vertical ? w / aspect : h * aspect);
      }),
    [items, slides, media, o.itemSize, o.itemSizePx, vertical, w, h],
  );
  const { starts, total } = useMemo(() => stripLayout(lengths, o.gap), [lengths, o.gap]);
  const viewLength = vertical ? h : w;
  const copies = total > 0 && viewLength > 0 ? Math.ceil(viewLength / total) + 1 : 0;

  const stripRef = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const pauseUntil = useRef(0);
  const current = useRef(-1);

  const apply = () => {
    const el = stripRef.current;
    if (!el) return;
    const d = reverse ? pos.current - total : -pos.current;
    el.style.transform = vertical ? `translate3d(0, ${d}px, 0)` : `translate3d(${d}px, 0, 0)`;
  };

  // Valori sempre aggiornati per il ciclo di animazione.
  const latest = useRef({ items, starts, total, onSlideChange });
  useLayoutEffect(() => {
    latest.current = { items, starts, total, onSlideChange };
  });

  const report = () => {
    const l = latest.current;
    if (!l.items.length) return;
    const i = itemAt(pos.current, l.starts);
    if (i !== current.current) {
      current.current = i;
      l.onSlideChange?.(l.items[i] ?? null);
    }
  };

  useLayoutEffect(() => {
    if (pos.current >= total) pos.current = total ? pos.current % total : 0;
    apply();
    report();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [total, vertical, reverse]);

  useEffect(() => {
    if (!items.length) onSlideChange?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items.length]);

  useEffect(() => {
    if (!playing || total <= 0) return;
    let raf = 0;
    let last = performance.now();
    const tick = (t: number) => {
      const dt = Math.min(0.1, (t - last) / 1000);
      last = t;
      if (t >= pauseUntil.current) {
        const l = latest.current;
        const step = advanceStrip(
          pos.current,
          o.speed * dt,
          l.starts,
          l.total,
          o.pauseOnEachMs > 0,
        );
        pos.current = step.pos;
        if (step.stopped !== null) pauseUntil.current = t + o.pauseOnEachMs;
        apply();
        report();
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playing, total, o.speed, o.pauseOnEachMs]);

  useImperativeHandle(
    controlRef,
    () => ({
      next: () => {
        const l = latest.current;
        if (!l.total) return;
        const i = itemAt(pos.current, l.starts);
        pos.current = l.starts[(i + 1) % l.starts.length] ?? 0;
        pauseUntil.current = 0;
        apply();
        report();
      },
      prev: () => {
        const l = latest.current;
        if (!l.total) return;
        const i = itemAt(pos.current, l.starts);
        pos.current = l.starts[(i - 1 + l.starts.length) % l.starts.length] ?? 0;
        pauseUntil.current = 0;
        apply();
        report();
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const cross = vertical ? w : h;
  return (
    <div
      ref={boxRef}
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: channel.background }}
    >
      <div
        ref={stripRef}
        style={{ position: 'absolute', left: 0, top: 0, willChange: 'transform' }}
      >
        {Array.from({ length: copies }, (_, c) =>
          items.map((item, i) => (
            <ScrollItem
              key={`${c}-${item.itemId}`}
              item={item}
              slide={slides[item.slideId]!}
              slides={slides}
              media={media}
              offset={c * total + starts[i]!}
              length={lengths[i]!}
              cross={cross}
              vertical={vertical}
              preview={preview}
              onError={onError}
            />
          )),
        )}
      </div>
    </div>
  );
}

/** Un elemento della striscia: attivo (video in riproduzione, widget aggiornati) solo se visibile. */
function ScrollItem({
  item,
  slide,
  slides,
  media,
  offset,
  length,
  cross,
  vertical,
  preview,
  onError,
}: {
  item: ManifestItem;
  slide: RenderSlideDto;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  offset: number;
  length: number;
  cross: number;
  vertical: boolean;
  preview?: boolean;
  onError?: (err: Error, slideId: number) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') {
      setVisible(true);
      return;
    }
    const io = new IntersectionObserver((entries) =>
      setVisible(entries.some((e) => e.isIntersecting)),
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);
  const shown = useMemo(() => cellSlide(slide), [slide]);
  return (
    <div
      ref={ref}
      style={{
        position: 'absolute',
        overflow: 'hidden',
        ...(vertical
          ? { left: 0, top: offset, width: cross, height: length }
          : { top: 0, left: offset, height: cross, width: length }),
      }}
    >
      <SlideRenderer
        slide={shown}
        slides={slides}
        media={media}
        active={visible}
        preview={preview}
        onError={(err) => onError?.(err, item.slideId)}
      />
    </div>
  );
}
