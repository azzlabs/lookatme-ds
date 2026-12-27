import { CircleAlert, CircleCheck, Info, X } from 'lucide-react';
import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';

type ToastTone = 'success' | 'danger' | 'info';

interface ToastItem {
  id: number;
  tone: ToastTone;
  message: ReactNode;
}

interface ToastApi {
  success: (message: ReactNode) => void;
  error: (message: ReactNode) => void;
  info: (message: ReactNode) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

const ICONS = { success: CircleCheck, danger: CircleAlert, info: Info };
const BAR = { success: 'border-l-success', danger: 'border-l-danger', info: 'border-l-info' };
const ICON_COLOR = { success: 'text-success', danger: 'text-danger', info: 'text-info' };

let nextId = 1;

/** Temporary notifications at the bottom right. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);

  const dismiss = useCallback(
    (id: number) => setItems((list) => list.filter((t) => t.id !== id)),
    [],
  );

  const push = useCallback(
    (tone: ToastTone, message: ReactNode) => {
      const id = nextId++;
      setItems((list) => [...list.slice(-4), { id, tone, message }]);
      setTimeout(() => dismiss(id), tone === 'danger' ? 8000 : 5000);
    },
    [dismiss],
  );

  const api = useMemo<ToastApi>(
    () => ({
      success: (m) => push('success', m),
      error: (m) => push('danger', m),
      info: (m) => push('info', m),
    }),
    [push],
  );

  return (
    <ToastContext value={api}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[calc(100%-2rem)] max-w-sm flex-col gap-2"
      >
        {items.map((t) => {
          const Icon = ICONS[t.tone];
          return (
            <div
              key={t.id}
              role={t.tone === 'danger' ? 'alert' : 'status'}
              className={cn(
                'pointer-events-auto flex items-start gap-3 rounded-default border border-l-4 border-border bg-white px-4 py-3 shadow-card',
                BAR[t.tone],
              )}
            >
              <Icon className={cn('mt-0.5 size-4 shrink-0', ICON_COLOR[t.tone])} aria-hidden />
              <div className="min-w-0 flex-1 text-sm text-gray-800">{t.message}</div>
              <button
                type="button"
                onClick={() => dismiss(t.id)}
                aria-label="Chiudi notifica"
                className="text-gray-400 hover:text-gray-800"
              >
                <X className="size-4" aria-hidden />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext>
  );
}

export function useToast(): ToastApi {
  const api = use(ToastContext);
  if (!api) throw new Error('useToast richiede ToastProvider');
  return api;
}
