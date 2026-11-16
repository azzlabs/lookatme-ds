import { dataSourceKey, type DataSourceRef, type WidgetDataEnvelope } from '@lookatme/shared';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  DataContext,
  EnvContext,
  WIDGET_SOURCE_CHANGED,
  type RenderEnv,
  type WidgetDataSource,
} from './state.js';

export function RenderEnvProvider({ value, children }: { value: RenderEnv; children: ReactNode }) {
  return <EnvContext value={value}>{children}</EnvContext>;
}
/** Player: i dati arrivano via WebSocket e vengono passati così come sono. */
export function StaticWidgetDataProvider({
  data,
  children,
}: {
  data: Record<string, WidgetDataEnvelope>;
  children: ReactNode;
}) {
  const value = useMemo<WidgetDataSource>(
    () => ({ get: (k) => data[k], request: () => undefined }),
    [data],
  );
  return <DataContext value={value}>{children}</DataContext>;
}

/** Dashboard: scarica i dati dal server alla prima richiesta (con la stessa cache dei player). */
export function RestWidgetDataProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<Record<string, WidgetDataEnvelope>>({});
  const requested = useRef(new Map<string, number>());

  const request = useCallback((ref: DataSourceRef) => {
    const key = dataSourceKey(ref);
    const last = requested.current.get(key);
    // Una richiesta ogni 5 minuti al massimo per sorgente.
    if (last && Date.now() - last < 5 * 60_000) return;
    requested.current.set(key, Date.now());
    const qs = new URLSearchParams(Object.entries(ref.params).map(([k, v]) => [k, String(v)]));
    fetch(`/api/widgets/data/${ref.source}?${qs}`, {
      headers: { Accept: 'application/json' },
      credentials: 'same-origin',
    })
      .then(async (res) => {
        const body = (await res.json()) as WidgetDataEnvelope | { error: { message: string } };
        const env: WidgetDataEnvelope =
          res.ok && 'fetchedAt' in body
            ? body
            : {
                data: null,
                fetchedAt: Date.now(),
                error: 'error' in body ? (body.error as { message: string }).message : 'Errore',
              };
        setData((d) => ({ ...d, [key]: env }));
      })
      .catch(() =>
        setData((d) => ({
          ...d,
          [key]: { data: null, fetchedAt: Date.now(), error: 'Server non raggiungibile' },
        })),
      );
  }, []);

  // Una sorgente cambiata sul server (es. un contatore): si riscaricano subito i suoi dati.
  const refs = useRef(new Map<string, DataSourceRef>());
  const remember = useCallback(
    (ref: DataSourceRef) => {
      refs.current.set(dataSourceKey(ref), ref);
      request(ref);
    },
    [request],
  );
  useEffect(() => {
    const onChange = (e: Event) => {
      const source = (e as CustomEvent<string>).detail;
      for (const [key, ref] of refs.current) {
        if (ref.source !== source) continue;
        requested.current.delete(key);
        request(ref);
      }
    };
    window.addEventListener(WIDGET_SOURCE_CHANGED, onChange);
    return () => window.removeEventListener(WIDGET_SOURCE_CHANGED, onChange);
  }, [request]);

  const value = useMemo<WidgetDataSource>(
    () => ({ get: (k) => data[k], request: remember }),
    [data, remember],
  );
  return <DataContext value={value}>{children}</DataContext>;
}
