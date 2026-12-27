import { dataSourceKey, type DataSourceRef, type WidgetDataEnvelope } from '@lookatme/shared';
import { createContext, use, useEffect, useLayoutEffect, useState } from 'react';

/** Window event: a source changed on the server (`detail` = source type). */
export const WIDGET_SOURCE_CHANGED = 'lam:widget-source-changed';

/** Widget source data: from the WebSocket on the player, via REST in the dashboard. */
export interface WidgetDataSource {
  get(key: string): WidgetDataEnvelope | undefined;
  /** Requests a source's data (in the dashboard it fetches it; on the player it arrives by itself). */
  request(ref: DataSourceRef): void;
}

export const DataContext = createContext<WidgetDataSource>({
  get: () => undefined,
  request: () => undefined,
});

/** Current time and time zone: on the player the time is the server's. */
export interface RenderEnv {
  now: () => number;
  timezone: string;
}
export const EnvContext = createContext<RenderEnv>({ now: Date.now, timezone: 'Europe/Rome' });

export const useRenderEnv = () => use(EnvContext);

export const useWidgetDataSource = () => use(DataContext);

/** Data of a widget's source (undefined until it arrives). */
export function useWidgetData(ref: DataSourceRef | null): WidgetDataEnvelope | undefined {
  const ctx = use(DataContext);
  const key = ref ? dataSourceKey(ref) : null;
  useEffect(() => {
    if (ref) ctx.request(ref);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, ctx.request]);
  return key ? ctx.get(key) : undefined;
}

/**
 * Size in reference px of the box (scale transforms don't count).
 * Callback ref: the widget may change element (message → content) and the measurement follows it.
 */
export function useBoxSize<T extends HTMLElement>() {
  const [el, setEl] = useState<T | null>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!el) return;
    const update = () =>
      setSize((s) =>
        s.w === el.clientWidth && s.h === el.clientHeight
          ? s
          : { w: el.clientWidth, h: el.clientHeight },
      );
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [el]);
  return [setEl, size] as const;
}

/** Value that updates at intervals (for clocks and countdowns). */
export function useTicker(intervalMs: number, active = true): number {
  const { now } = useRenderEnv();
  const [t, setT] = useState(() => now());
  useEffect(() => {
    if (!active) return;
    // Aligned to the full second (or minute), so the clock ticks at the right moment.
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      const n = now();
      setT(n);
      timer = setTimeout(tick, intervalMs - (n % intervalMs) + 5);
    };
    tick();
    return () => clearTimeout(timer);
  }, [intervalMs, active, now]);
  return t;
}
