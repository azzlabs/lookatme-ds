import type { ImportProgressEvent } from './imports.js';

/** Entità che la dashboard può dover ricaricare (prefissi delle query). */
export type DataEntity =
  | 'slides'
  | 'media'
  | 'tags'
  | 'imports'
  | 'users'
  | 'channels'
  | 'screens'
  | 'schedules'
  | 'settings'
  | 'counters';

/** Messaggi server → dashboard sul WebSocket `/api/ws/admin` (vedi specs/03-api-server.md). */
export type AdminServerMessage =
  | { type: 'data:changed'; entity: DataEntity; ids?: number[] }
  | ({ type: 'import:progress' } & ImportProgressEvent)
  | {
      type: 'screen:status';
      screenId: number;
      online: boolean;
      lastSeenAt: number | null;
      channelId: number | null;
      slideId: number | null;
    }
  | {
      type: 'notification';
      level: 'success' | 'info' | 'warning' | 'danger';
      message: string;
      link?: string;
    };
