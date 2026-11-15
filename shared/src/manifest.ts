import type { ChannelLayout, SlideshowOptions } from './channels.js';
import type { RenderMediaDto } from './media.js';
import type { Orientation, ScreenCommand } from './screens.js';
import type { RenderSlideDto } from './slides.js';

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
  layoutOptions: SlideshowOptions;
  background: string;
  items: ManifestItem[];
}

/**
 * Tutto ciò che serve al player per riprodurre uno schermo (vedi specs/06-schermi-player.md#manifest).
 * Le programmazioni (`schedules`) arrivano in M4: fino ad allora va in onda il canale predefinito.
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
  schedules: unknown[];
  channels: Record<number, ManifestChannel>;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  dataSources: Record<string, unknown>;
}

/** Canale da mostrare adesso. In M4 terrà conto delle programmazioni. */
export function activeChannelId(
  manifest: Pick<Manifest, 'defaultChannelId' | 'channels'>,
): number | null {
  const id = manifest.defaultChannelId;
  return id !== null && manifest.channels[id] ? id : null;
}

export const PLAYER_VERSION = '0.3.0';

/** Messaggi server → player (`/api/ws/player`). */
export type PlayerServerMessage =
  | { type: 'welcome'; serverTime: number; manifestVersion: string }
  | { type: 'manifest:updated'; version: string }
  | { type: 'command'; command: ScreenCommand }
  | { type: 'time:sync'; serverTime: number }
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
