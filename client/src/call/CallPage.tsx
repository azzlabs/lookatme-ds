import { COUNTER_LABEL_MAX, type CounterOperatorState } from '@lookatme/shared';
import { Minus, Pencil, Ticket } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { ApiClientError, apiFetch } from '../lib/api.js';
import { cn } from '../lib/cn.js';
import { setLanguage, t } from '../lib/i18n.js';
import { storage } from '../lib/storage.js';
import { CounterConnection } from './connection.js';

/**
 * Operator page of a counter (see specs/14-counters.md#operator-page--calltoken):
 * `/call/<token>`. First you set the label (e.g. "Sportello 2"), saved on the device;
 * then there is only the button to call the next number and, below, the one to go back.
 */
const token = decodeURIComponent(location.pathname.split('/')[2] ?? '');
const labelKey = `lam:call-label:${token}`;

type Status =
  | { kind: 'loading' }
  | { kind: 'invalid' }
  | { kind: 'error'; message: string }
  | { kind: 'ready'; state: CounterOperatorState };

export function CallPage() {
  const [status, setStatus] = useState<Status>(token ? { kind: 'loading' } : { kind: 'invalid' });
  const [label, setLabel] = useState(() => storage.get(labelKey) ?? '');
  const [editing, setEditing] = useState(() => !storage.get(labelKey));
  const [connected, setConnected] = useState(false);
  const [pending, setPending] = useState<'next' | 'prev' | null>(null);
  const [error, setError] = useState<string | null>(null);

  // The page uses the screens' language (global setting): it reloads if it changes.
  const language = status.kind === 'ready' ? status.state.language : null;
  useEffect(() => {
    if (language) setLanguage(language);
  }, [language]);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    apiFetch<CounterOperatorState>(`/api/call/${encodeURIComponent(token)}`).then(
      (state) => !cancelled && setStatus({ kind: 'ready', state }),
      (err: unknown) => {
        if (cancelled) return;
        if (err instanceof ApiClientError && err.status === 404) setStatus({ kind: 'invalid' });
        else setStatus({ kind: 'error', message: (err as Error).message });
      },
    );
    const conn = new CounterConnection(token, {
      onState: (state) => setStatus({ kind: 'ready', state }),
      onConnected: setConnected,
      onInvalid: () => setStatus({ kind: 'invalid' }),
    });
    conn.start();
    return () => {
      cancelled = true;
      conn.stop();
    };
  }, []);

  const act = async (action: 'next' | 'prev') => {
    if (pending) return;
    setPending(action);
    setError(null);
    try {
      const state = await apiFetch<CounterOperatorState>(
        `/api/call/${encodeURIComponent(token)}/${action}`,
        { method: 'POST', body: { label } },
      );
      setStatus({ kind: 'ready', state });
      navigator.vibrate?.(action === 'next' ? 40 : [20, 40, 20]);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 404) setStatus({ kind: 'invalid' });
      else setError((err as Error).message);
    } finally {
      setPending(null);
    }
  };

  if (status.kind === 'loading')
    return (
      <Shell>
        <p className="text-white/70">{t('common.loading')}</p>
      </Shell>
    );
  if (status.kind === 'invalid') {
    return (
      <Shell>
        <p className="text-2xl font-bold">{t('call.invalidLink')}</p>
        <p className="mt-2 max-w-sm text-white/75">{t('call.invalidLinkHint')}</p>
      </Shell>
    );
  }
  if (status.kind === 'error') {
    return (
      <Shell>
        <p className="text-2xl font-bold">{t('player.serverUnreachable')}</p>
        <p className="mt-2 text-white/75">{status.message}</p>
        <button
          type="button"
          onClick={() => location.reload()}
          className="mt-6 rounded-full bg-white px-6 py-3 font-bold text-primary"
        >
          {t('widgetForm.retry')}
        </button>
      </Shell>
    );
  }

  const { state } = status;
  if (editing) {
    return (
      <Shell title={state.name}>
        <LabelForm
          initial={label}
          onSave={(value) => {
            storage.set(labelKey, value);
            setLabel(value);
            setEditing(false);
          }}
          onCancel={label ? () => setEditing(false) : undefined}
        />
      </Shell>
    );
  }

  return (
    <Shell title={state.name} connected={connected}>
      <button
        type="button"
        onClick={() => setEditing(true)}
        className="mb-6 inline-flex items-center gap-2 rounded-full bg-white/15 px-4 py-1.5 text-sm font-bold"
        title={t('call.changeLabel')}
      >
        {label} <Pencil className="size-3.5" aria-hidden />
      </button>

      <p className="text-sm tracking-widest text-white/70 uppercase">
        {t('counters.currentNumber')}
      </p>
      <p className="text-8xl leading-none font-extrabold tabular-nums" aria-live="polite">
        {state.value}
      </p>
      <p className="mt-2 min-h-6 text-white/75">
        {state.lastCall && state.lastCall.number === state.value
          ? t('call.calledBy', { label: state.lastCall.label })
          : ''}
      </p>

      <button
        type="button"
        onClick={() => void act('next')}
        disabled={!!pending}
        className={cn(
          'mt-8 flex h-[34vh] max-h-80 min-h-44 w-full max-w-md flex-col items-center justify-center gap-1 rounded-3xl bg-white text-primary shadow-2xl transition active:scale-[0.97] disabled:opacity-70',
        )}
      >
        <span className="text-xl font-bold">
          {pending === 'next' ? t('call.calling') : t('call.callNext')}
        </span>
        <span className="text-6xl font-extrabold tabular-nums">{state.next}</span>
      </button>

      <button
        type="button"
        onClick={() => void act('prev')}
        disabled={!!pending || state.value <= 0}
        className="mt-6 inline-flex items-center gap-1.5 rounded-full border border-white/40 px-4 py-2 text-sm text-white/85 disabled:opacity-40"
      >
        <Minus className="size-4" aria-hidden /> {t('call.previous')}
      </button>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-danger/90 px-4 py-2 text-sm">
          {error}
        </p>
      )}
    </Shell>
  );
}

function Shell({
  title,
  connected,
  children,
}: {
  title?: string;
  connected?: boolean;
  children: React.ReactNode;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center bg-gradient-primary px-4 pt-6 pb-10 text-center text-white select-none">
      <header className="mb-8 flex w-full max-w-md items-center justify-between gap-3 text-left">
        <span className="flex min-w-0 items-center gap-2 text-lg font-extrabold">
          <Ticket className="size-6 shrink-0" aria-hidden />
          <span className="truncate">{title ?? t('widgets.counter.name')}</span>
        </span>
        {connected !== undefined && (
          <span className="flex shrink-0 items-center gap-1.5 text-xs text-white/75">
            <span
              className={cn('size-2 rounded-full', connected ? 'bg-success' : 'bg-warning')}
              aria-hidden
            />
            {connected ? t('player.connected') : t('call.reconnecting')}
          </span>
        )}
      </header>
      <div className="flex w-full flex-1 flex-col items-center justify-center">{children}</div>
    </main>
  );
}

function LabelForm({
  initial,
  onSave,
  onCancel,
}: {
  initial: string;
  onSave: (label: string) => void;
  onCancel?: () => void;
}) {
  const [value, setValue] = useState(initial);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (v) onSave(v);
  };
  return (
    <form onSubmit={submit} className="w-full max-w-sm text-left">
      <label htmlFor="label" className="mb-2 block text-xl font-bold">
        {t('call.yourLabel')}
      </label>
      <p className="mb-4 text-sm text-white/80">{t('call.labelHint')}</p>
      <input
        id="label"
        autoFocus
        value={value}
        maxLength={COUNTER_LABEL_MAX}
        onChange={(e) => setValue(e.target.value)}
        placeholder={t('call.labelPlaceholder')}
        className="mb-4 w-full rounded-xl border-0 px-4 py-3 text-lg text-gray-800 outline-none focus:ring-4 focus:ring-white/40"
      />
      <button
        type="submit"
        disabled={!value.trim()}
        className="w-full rounded-xl bg-white py-3 text-lg font-extrabold text-primary disabled:opacity-60"
      >
        {t('call.start')}
      </button>
      {onCancel && (
        <button type="button" onClick={onCancel} className="mt-3 w-full py-2 text-sm text-white/80">
          {t('common.cancel')}
        </button>
      )}
    </form>
  );
}
