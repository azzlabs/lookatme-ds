import type { ChannelLayout, LayoutOptions } from './channels.js';
import type { RenderMediaDto } from './media.js';
import type { Orientation, ScreenCommand } from './screens.js';
import { resolveChannel, type Resolution, type ScheduleRule } from './schedule.js';
import type { RenderSlideDto } from './slides.js';
import type { DataSourceRef } from './widgets.js';

/** Elemento di un canale nel manifest: durata già risolta. */
export interface ManifestItem {
  itemId: number;
  slideId: number;
  /** Durata effettiva in ms (per i video "fino alla fine": durata del video se nota, altrimenti la predefinita). */
  durationMs: number;
  /** Il video va mostrato fino alla fine: `durationMs` è solo un limite di sicurezza. */
  untilEnd: boolean;
  validFrom: number | null;
  validTo: number | null;
}

export interface ManifestChannel {
  id: number;
  name: string;
  layout: ChannelLayout;
  /** Opzioni del layout (lo schema dipende da `layout`). */
  layoutOptions: LayoutOptions;
  background: string;
  items: ManifestItem[];
}

/**
 * Tutto ciò che serve al player per riprodurre uno schermo (vedi specs/06-schermi-player.md#manifest).
 * Il canale in onda lo sceglie il player con `activeChannel`, anche senza rete.
 */
export interface Manifest {
  version: string;
  generatedAt: number;
  timezone: string;
  screen: {
    id: number;
    name: string;
    location: string;
    width: number;
    height: number;
    orientation: Orientation;
  };
  defaultChannelId: number | null;
  schedules: ScheduleRule[];
  channels: Record<number, ManifestChannel>;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  /** Sorgenti di dati dei widget: i dati arrivano via WebSocket (`widget:data`). */
  dataSources: Record<string, DataSourceRef>;
}

/**
 * Canale da mostrare nell'istante `now` secondo programmazione e canale predefinito.
 * Un canale programmato ma assente dal manifest viene ignorato (nessun canale).
 */
export function activeChannel(
  manifest: Pick<Manifest, 'defaultChannelId' | 'channels' | 'schedules' | 'timezone'>,
  now: number,
): Resolution {
  const r = resolveChannel(now, manifest.timezone, manifest.schedules, manifest.defaultChannelId);
  return r.channelId !== null && !manifest.channels[r.channelId] ? { ...r, channelId: null } : r;
}

export const PLAYER_VERSION = '0.3.0';

/** Messaggi server → player (`/api/ws/player`). */
export type PlayerServerMessage =
  | { type: 'welcome'; serverTime: number; manifestVersion: string }
  | { type: 'manifest:updated'; version: string }
  | { type: 'command'; command: ScreenCommand }
  | { type: 'time:sync'; serverTime: number }
  | { type: 'widget:data'; key: string; data: unknown; fetchedAt: number; error: string | null }
  | { type: 'screen:revoked' };

/** Messaggi player → server. */
export type PlayerClientMessage =
  | {
      type: 'hello';
      playerVersion: string;
      userAgent: string;
      viewport: { w: number; h: number };
      manifestVersion: string | null;
      sentAt: number;
    }
  | { type: 'status'; channelId: number | null; slideId: number | null }
  | { type: 'error'; message: string; slideId?: number };

/** Codici di chiusura del WebSocket del player. */
export const WS_CLOSE = {
  unknownScreen: 4404,
  revoked: 4410,
} as const;
