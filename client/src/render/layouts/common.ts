import type {
  CompositionConfig,
  ManifestItem,
  RenderMediaDto,
  RenderSlideDto,
} from '@lookatme/shared';
import { useEffect, useMemo, useState } from 'react';
import { playableItems } from '../sequence.js';

/** Recheck of item validity (an item may start or end). */
const RECHECK_MS = 30_000;

/** Items playable now; updates itself when validity changes. */
export function usePlayable(
  items: ManifestItem[],
  slides: Record<number, RenderSlideDto>,
  now: () => number,
): ManifestItem[] {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), RECHECK_MS);
    return () => clearInterval(t);
  }, []);
  const list = useMemo(
    () => playableItems(items, now(), (id) => !!slides[id]),
    // `tick` forces the periodic recomputation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [items, slides, now, tick],
  );
  // Same list (same items) = same reference, so animations don't restart.
  const [stable, setStable] = useState(list);
  const key = list.map((i) => `${i.itemId}:${i.slideId}:${i.durationMs}`).join(',');
  const [lastKey, setLastKey] = useState(key);
  if (key !== lastKey) {
    setLastKey(key);
    setStable(list);
  }
  return stable;
}

/**
 * Slide fitted to a cell or a strip: videos are muted and loop
 * (the layout decides the duration), images and videos use the given fit.
 */
export function cellSlide(slide: RenderSlideDto, fit?: 'cover' | 'contain'): RenderSlideDto {
  if (slide.type !== 'image' && slide.type !== 'video') return slide;
  const config = { ...(slide.config as Record<string, unknown>) };
  if (fit) config.fit = fit;
  if (slide.type === 'video') {
    config.muted = true;
    config.loop = true;
    config.playUntilEnd = false;
  }
  return { ...slide, config: config as RenderSlideDto['config'] };
}

/** Natural aspect ratio (width / height) of a slide, if known. */
export function slideAspect(
  slide: RenderSlideDto | undefined,
  media: Record<number, RenderMediaDto>,
): number | null {
  if (!slide) return null;
  if (slide.type === 'composition') {
    const c = (slide.config as CompositionConfig).canvas;
    return c.width / c.height;
  }
  if (slide.type === 'image' || slide.type === 'video') {
    const m = media[(slide.config as { mediaId: number }).mediaId];
    if (m?.width && m.height) return m.width / m.height;
  }
  return null;
}

/** Splits into pages of `size` items. */
export function chunk<T>(list: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < list.length; i += size) out.push(list.slice(i, i + size));
  return out;
}

/** Start positions of the items of a strip and total length (with gaps). */
export function stripLayout(lengths: number[], gap: number): { starts: number[]; total: number } {
  const starts: number[] = [];
  let pos = 0;
  for (const len of lengths) {
    starts.push(pos);
    pos += len + gap;
  }
  return { starts, total: pos };
}

/**
 * Strip advance: new position moving from `from` by `delta` px.
 * With `stopAtStarts` it stops at the first item start crossed (for the pause).
 */
export function advanceStrip(
  from: number,
  delta: number,
  starts: number[],
  total: number,
  stopAtStarts: boolean,
): { pos: number; stopped: number | null } {
  if (total <= 0) return { pos: 0, stopped: null };
  let to = from + delta;
  let stopped: number | null = null;
  if (stopAtStarts) {
    const base = Math.floor(from / total) * total;
    for (const offset of [0, total]) {
      for (let i = 0; i < starts.length; i++) {
        const s = base + offset + starts[i]!;
        if (s > from && s <= to) {
          to = s;
          stopped = i;
          break;
        }
      }
      if (stopped !== null) break;
    }
  }
  return { pos: to % total, stopped };
}

/** Index of the item at the start of the area (binary search over the starts). */
export function itemAt(pos: number, starts: number[]): number {
  let lo = 0;
  let hi = starts.length - 1;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if (starts[mid]! <= pos) lo = mid;
    else hi = mid - 1;
  }
  return lo;
}
