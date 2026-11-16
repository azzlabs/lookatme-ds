import type { GridOptions, ManifestItem, RenderMediaDto, RenderSlideDto } from '@lookatme/shared';
import { useEffect, useImperativeHandle, useMemo, useState } from 'react';
import type { ChannelRendererProps } from '../ChannelRenderer.js';
import { SlideRenderer } from '../SlideRenderer.js';
import { cellSlide, chunk, usePlayable } from './common.js';
import { TransitionSwitch } from './TransitionSwitch.js';

/**
 * Layout "grid" (vedi specs/07-canali.md#3-grid): più slide contemporaneamente.
 * Con più slide che celle: pagine a rotazione, oppure celle che ruotano ognuna per conto suo.
 */
export function GridRenderer(props: ChannelRendererProps) {
  const { channel, slides, now = Date.now } = props;
  const o = channel.layoutOptions as GridOptions;
  const items = usePlayable(channel.items, slides, now);
  return (
    <div
      style={{ position: 'absolute', inset: 0, overflow: 'hidden', background: channel.background }}
    >
      {o.overflow === 'rotate-cells' && items.length > o.columns * o.rows ? (
        <RotatingGrid {...props} o={o} items={items} />
      ) : (
        <PagedGrid {...props} o={o} items={items} />
      )}
    </div>
  );
}

interface InnerProps extends ChannelRendererProps {
  o: GridOptions;
  items: ManifestItem[];
}

function gridStyle(o: GridOptions) {
  return {
    position: 'absolute',
    inset: 0,
    display: 'grid',
    gridTemplateColumns: `repeat(${o.columns}, minmax(0, 1fr))`,
    gridTemplateRows: `repeat(${o.rows}, minmax(0, 1fr))`,
    gap: o.gap,
    padding: o.padding,
  } as const;
}

function Cell({ o, children }: { o: GridOptions; children?: React.ReactNode }) {
  return (
    <div
      style={{
        position: 'relative',
        overflow: 'hidden',
        background: o.cellBackground,
        borderRadius: o.cellRadius,
      }}
    >
      {children}
    </div>
  );
}

function CellContent({
  item,
  slides,
  media,
  o,
  active,
  preview,
  onError,
}: {
  item: ManifestItem;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  o: GridOptions;
  active: boolean;
  preview?: boolean;
  onError?: (err: Error, slideId: number) => void;
}) {
  const slide = useMemo(
    () => cellSlide(slides[item.slideId]!, o.fit),
    [slides, item.slideId, o.fit],
  );
  return (
    <SlideRenderer
      slide={slide}
      slides={slides}
      media={media}
      active={active}
      preview={preview}
      onError={(err) => onError?.(err, item.slideId)}
    />
  );
}

/** Pagine da colonne × righe che si alternano ogni `pageDurationMs`. */
function PagedGrid({
  o,
  items,
  slides,
  media,
  playing = true,
  preview,
  controlRef,
  onSlideChange,
  onError,
}: InnerProps) {
  const cells = o.columns * o.rows;
  const pages = useMemo(() => chunk(items, cells), [items, cells]);
  const [page, setPage] = useState(0);
  const index = pages.length ? page % pages.length : 0;
  const current = pages[index] ?? [];

  useEffect(() => {
    if (!playing || pages.length < 2) return;
    const t = setTimeout(() => setPage((p) => p + 1), o.pageDurationMs);
    return () => clearTimeout(t);
  }, [playing, page, pages.length, o.pageDurationMs]);

  const first = current[0] ?? null;
  useEffect(() => {
    onSlideChange?.(first);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first?.itemId]);

  useImperativeHandle(
    controlRef,
    () => ({
      next: () => setPage((p) => p + 1),
      prev: () => setPage((p) => p - 1 + Math.max(pages.length, 1)),
    }),
    [pages.length],
  );

  return (
    <TransitionSwitch id={`page-${index}`} transition={o.transition} durationMs={o.transitionMs}>
      <div style={gridStyle(o)}>
        {Array.from({ length: cells }, (_, c) => {
          const item = current[c];
          return (
            <Cell key={item ? `i${item.itemId}` : `empty${c}`} o={o}>
              {item && (
                <CellContent
                  item={item}
                  slides={slides}
                  media={media}
                  o={o}
                  active
                  preview={preview}
                  onError={onError}
                />
              )}
            </Cell>
          );
        })}
      </div>
    </TransitionSwitch>
  );
}

/** Ogni cella ruota tra le sue slide (slide i → cella i mod celle), con cambi sfalsati. */
function RotatingGrid({
  o,
  items,
  slides,
  media,
  playing = true,
  preview,
  onSlideChange,
  onError,
}: InnerProps) {
  const cells = o.columns * o.rows;
  const perCell = useMemo(
    () => Array.from({ length: cells }, (_, c) => items.filter((_, i) => i % cells === c)),
    [items, cells],
  );
  useEffect(() => {
    onSlideChange?.(items[0] ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items[0]?.itemId]);
  return (
    <div style={gridStyle(o)}>
      {perCell.map((list, c) => (
        <Cell key={c} o={o}>
          {list.length > 0 && (
            <RotatingCell
              list={list}
              cell={c}
              cells={cells}
              slides={slides}
              media={media}
              o={o}
              playing={playing}
              preview={preview}
              onError={onError}
            />
          )}
        </Cell>
      ))}
    </div>
  );
}

function RotatingCell({
  list,
  cell,
  cells,
  slides,
  media,
  o,
  playing,
  preview,
  onError,
}: {
  list: ManifestItem[];
  cell: number;
  cells: number;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  o: GridOptions;
  playing: boolean;
  preview?: boolean;
  onError?: (err: Error, slideId: number) => void;
}) {
  const [step, setStep] = useState(0);
  const item = list[step % list.length]!;

  useEffect(() => {
    if (!playing || list.length < 2) return;
    // Il primo cambio è sfalsato in base alla posizione della cella.
    const stagger = step === 0 ? (item.durationMs * cell) / cells : 0;
    const t = setTimeout(() => setStep((s) => s + 1), item.durationMs + stagger);
    return () => clearTimeout(t);
  }, [playing, step, list.length, item.durationMs, cell, cells]);

  return (
    <TransitionSwitch
      id={`${item.itemId}-${step % list.length}`}
      transition={o.transition}
      durationMs={o.transitionMs}
    >
      <CellContent
        item={item}
        slides={slides}
        media={media}
        o={o}
        active
        preview={preview}
        onError={onError}
      />
    </TransitionSwitch>
  );
}
