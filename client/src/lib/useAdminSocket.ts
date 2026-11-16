import {
  FINISHED_IMPORT_STATUSES,
  type AdminServerMessage,
  type ImportDto,
} from '@lookatme/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { useToast } from '../ui/Toast.js';
import { useNotifications } from './notifications.js';
import { WIDGET_SOURCE_CHANGED } from '../render/widgets/state.js';

/**
 * Connessione WebSocket della dashboard (`/api/ws/admin`): mantiene aggiornate
 * le liste aperte, l'avanzamento delle importazioni e mostra le notifiche.
 * Si riconnette da sola con attese crescenti (1 s → 30 s).
 */
export function useAdminSocket(): void {
  const qc = useQueryClient();
  const toast = useToast();
  const { push } = useNotifications();

  useEffect(() => {
    let ws: WebSocket | null = null;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    // Gli stati degli schermi possono arrivare a raffica: un aggiornamento al secondo al massimo.
    let screensTimer: ReturnType<typeof setTimeout> | undefined;
    const refreshScreens = () => {
      if (screensTimer) return;
      screensTimer = setTimeout(() => {
        screensTimer = undefined;
        void qc.invalidateQueries({ queryKey: ['screens'] });
        void qc.invalidateQueries({ queryKey: ['stats'] });
      }, 1000);
    };

    const handle = (msg: AdminServerMessage) => {
      switch (msg.type) {
        case 'data:changed':
          void qc.invalidateQueries({ queryKey: [msg.entity] });
          if (msg.entity === 'slides') void qc.invalidateQueries({ queryKey: ['slide'] });
          // Le anteprime degli schermi dipendono da contenuti e canali.
          if (['slides', 'media', 'channels', 'settings'].includes(msg.entity)) {
            void qc.invalidateQueries({ queryKey: ['screens', 'manifest'] });
          }
          if (['screens', 'channels', 'slides', 'media'].includes(msg.entity)) {
            void qc.invalidateQueries({ queryKey: ['stats'] });
          }
          // Le anteprime dei widget "Chiama numero" si aggiornano subito.
          if (msg.entity === 'counters') {
            window.dispatchEvent(new CustomEvent(WIDGET_SOURCE_CHANGED, { detail: 'counter' }));
          }
          break;
        case 'screen:status':
          refreshScreens();
          break;
        case 'import:progress': {
          const { type: _t, importId, ...progress } = msg;
          qc.setQueryData<ImportDto>(['import', importId], (old) =>
            old ? { ...old, ...progress } : old,
          );
          if (FINISHED_IMPORT_STATUSES.includes(msg.status)) {
            void qc.invalidateQueries({ queryKey: ['import', importId] });
            void qc.invalidateQueries({ queryKey: ['imports'] });
          }
          break;
        }
        case 'notification': {
          const show =
            msg.level === 'danger'
              ? toast.error
              : msg.level === 'success'
                ? toast.success
                : toast.info;
          show(msg.message);
          push({ level: msg.level, message: msg.message, ...(msg.link ? { link: msg.link } : {}) });
          break;
        }
      }
    };

    const connect = () => {
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      ws = new WebSocket(`${proto}//${location.host}/api/ws/admin`);
      ws.onopen = () => {
        retry = 0;
      };
      ws.onmessage = (e) => {
        try {
          handle(JSON.parse(String(e.data)) as AdminServerMessage);
        } catch {
          // messaggio non valido: ignorato
        }
      };
      ws.onclose = (e) => {
        ws = null;
        // 4401/4001: sessione assente o chiusa, non ha senso riprovare.
        if (stopped || e.code === 4401 || e.code === 4001) return;
        const delay = Math.min(30_000, 1000 * 2 ** retry++) * (0.75 + Math.random() * 0.5);
        timer = setTimeout(connect, delay);
      };
    };

    connect();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearTimeout(screensTimer);
      ws?.close(1000);
    };
  }, [qc, toast, push]);
}
