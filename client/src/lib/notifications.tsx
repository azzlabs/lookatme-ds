import { createContext, use, useCallback, useMemo, useState, type ReactNode } from 'react';

export interface AppNotification {
  id: number;
  level: 'success' | 'info' | 'warning' | 'danger';
  message: string;
  link?: string;
  at: number;
  read: boolean;
}

interface NotificationsApi {
  items: AppNotification[];
  unread: number;
  push: (n: Omit<AppNotification, 'id' | 'at' | 'read'>) => void;
  markAllRead: () => void;
  clear: () => void;
}

const Ctx = createContext<NotificationsApi | null>(null);
const MAX = 30;
let seq = 0;

/** Notifiche della sessione (campanella della topbar): non vengono salvate sul server. */
export function NotificationsProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<AppNotification[]>([]);
  const push = useCallback<NotificationsApi['push']>((n) => {
    setItems((list) => [{ ...n, id: ++seq, at: Date.now(), read: false }, ...list].slice(0, MAX));
  }, []);
  const markAllRead = useCallback(
    () => setItems((list) => list.map((n) => ({ ...n, read: true }))),
    [],
  );
  const clear = useCallback(() => setItems([]), []);
  const api = useMemo(
    () => ({ items, unread: items.filter((n) => !n.read).length, push, markAllRead, clear }),
    [items, push, markAllRead, clear],
  );
  return <Ctx value={api}>{children}</Ctx>;
}

export function useNotifications(): NotificationsApi {
  const api = use(Ctx);
  if (!api) throw new Error('useNotifications richiede NotificationsProvider');
  return api;
}
