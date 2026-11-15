import type { HealthResponse } from '@lookatme/shared';
import { CircleCheck, CircleX, LoaderCircle, MonitorPlay } from 'lucide-react';
import { useEffect, useState } from 'react';
import { ApiClientError, apiFetch } from '../lib/api.js';

type HealthState =
  | { status: 'loading' }
  | { status: 'ok'; data: HealthResponse }
  | { status: 'error'; message: string };

const SWATCHES = [
  ['primary', 'bg-primary'],
  ['success', 'bg-success'],
  ['info', 'bg-info'],
  ['warning', 'bg-warning'],
  ['danger', 'bg-danger'],
  ['secondary', 'bg-secondary'],
  ['dark', 'bg-dark'],
] as const;

/**
 * Pagina provvisoria della milestone M0: verifica che client, server e token
 * grafici funzionino. Verrà sostituita dalla shell della dashboard in M1.
 */
export function App() {
  const [health, setHealth] = useState<HealthState>({ status: 'loading' });

  useEffect(() => {
    apiFetch<HealthResponse>('/api/health')
      .then((data) => setHealth({ status: 'ok', data }))
      .catch((err: unknown) =>
        setHealth({
          status: 'error',
          message: err instanceof ApiClientError ? err.message : 'Errore sconosciuto',
        }),
      );
  }, []);

  return (
    <div className="flex min-h-screen">
      <aside className="bg-gradient-primary hidden w-sidebar shrink-0 md:block">
        <div className="flex h-topbar items-center justify-center gap-2 text-white">
          <MonitorPlay className="size-8 -rotate-12" aria-hidden />
          <span className="text-base font-extrabold tracking-[.05rem] uppercase">LookAtMe-DS</span>
        </div>
        <hr className="mx-4 mb-4 border-white/15" />
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="mb-6 h-topbar bg-white shadow-card" />

        <main className="flex-1 px-6">
          <h1 className="mb-6 text-[1.75rem] font-normal">Fondamenta</h1>

          <div className="mb-6 rounded-default border border-border bg-white shadow-card">
            <div className="rounded-t-default border-b border-border bg-gray-100 px-5 py-3">
              <h6 className="m-0 font-bold text-primary">Stato del server</h6>
            </div>
            <div className="p-5">
              {health.status === 'loading' && (
                <p className="flex items-center gap-2">
                  <LoaderCircle className="size-4 animate-spin" aria-hidden /> Controllo in corso…
                </p>
              )}
              {health.status === 'ok' && (
                <p className="flex items-center gap-2 text-gray-800">
                  <CircleCheck className="size-4 text-success" aria-hidden />
                  Server raggiungibile — versione {health.data.version}, database ok
                </p>
              )}
              {health.status === 'error' && (
                <p className="flex items-center gap-2 text-danger">
                  <CircleX className="size-4" aria-hidden /> {health.message}
                </p>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-6 md:grid-cols-4 xl:grid-cols-7">
            {SWATCHES.map(([name, cls]) => (
              <div
                key={name}
                className="rounded-default border border-border bg-white p-3 shadow-card"
              >
                <div className={`mb-2 h-12 rounded-default ${cls}`} />
                <div className="text-xs font-bold text-gray-800 uppercase">{name}</div>
              </div>
            ))}
          </div>
        </main>

        <footer className="mt-6 bg-white py-6 text-center text-sm">LookAtMe-DS © 2026</footer>
      </div>
    </div>
  );
}
