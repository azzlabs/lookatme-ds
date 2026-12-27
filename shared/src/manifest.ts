import type { ChannelLayout, LayoutOptions } from './channels.js';
import type { Language } from './i18n/index.js';
import type { RenderMediaDto } from './media.js';
import type { Orientation, ScreenCommand } from './screens.js';
import { resolveChannel, type Resolution, type ScheduleRule } from './schedule.js';
import type { RenderSlideDto } from './slides.js';
import type { DataSourceRef } from './widgets.js';

/** Channel item in the manifest: duration already resolved. */
export interface ManifestItem {
  itemId: number;
  slideId: number;
  /** Effective duration in ms (for "until the end" videos: the video's duration if known, otherwise the default). */
  durationMs: number;
  /** The video must be shown until the end: `durationMs` is only a safety limit. */
  untilEnd: boolean;
  validFrom: number | null;
  validTo: number | null;
}

export interface ManifestChannel {
  id: number;
  name: string;
  layout: ChannelLayout;
  /** Layout options (the schema depends on `layout`). */
  layoutOptions: LayoutOptions;
  background: string;
  items: ManifestItem[];
}

/**
 * Everything the player needs to play a screen (see specs/06-screens-player.md#manifest).
 * The player picks the channel on air with `activeChannel`, even without a network.
 */
export interface Manifest {
  version: string;
  generatedAt: number;
  timezone: string;
  /** Language of the screens (global setting): widget texts, dates, messages. */
  language: Language;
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
  /** Widget data sources: the data arrives via WebSocket (`widget:data`). */
  dataSources: Record<string, DataSourceRef>;
}

/**
 * Channel to show at instant `now` according to the schedule and the default channel.
 * A scheduled channel missing from the manifest is ignored (no channel).
 */
export function activeChannel(
  manifest: Pick<Manifest, 'defaultChannelId' | 'channels' | 'schedules' | 'timezone'>,
  now: number,
): Resolution {
  const r = resolveChannel(now, manifest.timezone, manifest.schedules, manifest.defaultChannelId);
  return r.channelId !== null && !manifest.channels[r.channelId] ? { ...r, channelId: null } : r;
}

export const PLAYER_VERSION = '0.3.0';

/** Server → player messages (`/api/ws/player`). */
export type PlayerServerMessage =
  | { type: 'welcome'; serverTime: number; manifestVersion: string }
  | { type: 'manifest:updated'; version: string }
  | { type: 'command'; command: ScreenCommand }
  | { type: 'time:sync'; serverTime: number }
  | { type: 'widget:data'; key: string; data: unknown; fetchedAt: number; error: string | null }
  | { type: 'screen:revoked' };

/** Player → server messages. */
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

/** Player WebSocket close codes. */
export const WS_CLOSE = {
  unknownScreen: 4404,
  revoked: 4410,
} as const;
