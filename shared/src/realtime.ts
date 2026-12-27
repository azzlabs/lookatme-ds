import type { Message } from './i18n/index.js';
import type { ImportProgressEvent } from './imports.js';

/** Entities the dashboard may need to reload (query prefixes). */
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

/** Server → dashboard messages on the `/api/ws/admin` WebSocket (see specs/03-server-api.md). */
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
      /** Translated by the dashboard in the user's language. */
      message: Message;
      link?: string;
    };
