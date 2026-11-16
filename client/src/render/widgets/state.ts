import { dataSourceKey, type DataSourceRef, type WidgetDataEnvelope } from '@lookatme/shared';
import { createContext, use, useEffect, useLayoutEffect, useState } from 'react';

/** Evento della finestra: una sorgente è cambiata sul server (`detail` = tipo di sorgente). */
export const WIDGET_SOURCE_CHANGED = 'lam:widget-source-changed';

/** Dati delle sorgenti dei widget: dal WebSocket sul player, via REST in dashboard. */
export interface WidgetDataSource {
  get(key: string): WidgetDataEnvelope | undefined;
  /** Chiede i dati di una sorgente (in dashboard li scarica; sul player arrivano da soli). */
  request(ref: DataSourceRef): void;
}

export const DataContext = createContext<WidgetDataSource>({
  get: () => undefined,
  request: () => undefined,
});

/** Ora corrente e fuso: sul player l'ora è quella del server. */
export interface RenderEnv {
  now: () => number;
  timezone: string;
}
export const EnvContext = createContext<RenderEnv>({ now: Date.now, timezone: 'Europe/Rome' });

export const useRenderEnv = () => use(EnvContext);

export const useWidgetDataSource = () => use(DataContext);

/** Dati della sorgente di un widget (undefined finché non arrivano). */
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
 * Dimensioni in px di riferimento del riquadro (le trasformazioni di scala non contano).
 * Callback ref: il widget può cambiare elemento (messaggio → contenuto) e la misura lo segue.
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

/** Valore che si aggiorna a intervalli (per orologi e conti alla rovescia). */
export function useTicker(intervalMs: number, active = true): number {
  const { now } = useRenderEnv();
  const [t, setT] = useState(() => now());
  useEffect(() => {
    if (!active) return;
    // Allineato al secondo (o minuto) pieno, così l'orologio scatta al momento giusto.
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
