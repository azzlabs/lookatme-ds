import { z } from 'zod';
import { bulkSelectionSchema, listQuerySchema } from './api.js';
import { slugSchema } from './channels.js';

export const ORIENTATIONS = [
  'landscape',
  'portrait',
  'landscape-flipped',
  'portrait-flipped',
] as const;
export type Orientation = (typeof ORIENTATIONS)[number];

export const ORIENTATION_LABELS: Record<Orientation, string> = {
  landscape: 'Orizzontale',
  portrait: 'Verticale (ruotato di 90°)',
  'landscape-flipped': 'Orizzontale capovolto (180°)',
  'portrait-flipped': 'Verticale (ruotato di 270°)',
};

/** Rotazione da applicare al contenuto per ogni orientamento. */
export const ORIENTATION_DEGREES: Record<Orientation, number> = {
  landscape: 0,
  portrait: 90,
  'landscape-flipped': 180,
  'portrait-flipped': 270,
};

export const RESOLUTION_PRESETS = [
  { label: 'Full HD orizzontale', width: 1920, height: 1080 },
  { label: 'Full HD verticale', width: 1080, height: 1920 },
  { label: 'HD orizzontale', width: 1280, height: 720 },
  { label: '4K orizzontale', width: 3840, height: 2160 },
  { label: '4K verticale', width: 2160, height: 3840 },
] as const;

export const SCREEN_COMMANDS = ['reload', 'identify', 'next', 'prev'] as const;
export type ScreenCommand = (typeof SCREEN_COMMANDS)[number];

export const screenInputSchema = z.object({
  name: z.string().trim().min(1, 'Il nome è obbligatorio').max(100, 'Massimo 100 caratteri'),
  slug: slugSchema,
  location: z.string().trim().max(200).default(''),
  width: z.number().int().min(320, 'Minimo 320 px').max(7680, 'Massimo 7680 px').default(1920),
  height: z.number().int().min(320, 'Minimo 320 px').max(7680, 'Massimo 7680 px').default(1080),
  orientation: z.enum(ORIENTATIONS).default('landscape'),
  defaultChannelId: z.number().int().positive().nullable().default(null),
});
export type ScreenInput = z.input<typeof screenInputSchema>;

export interface PlayerInfo {
  playerVersion: string;
  userAgent: string;
  viewport: { w: number; h: number };
}

export interface ScreenDto {
  id: number;
  name: string;
  slug: string;
  location: string;
  publicKey: string;
  width: number;
  height: number;
  orientation: Orientation;
  defaultChannel: { id: number; name: string } | null;
  online: boolean;
  lastSeenAt: number | null;
  /** Ciò che il player dichiara di mostrare in questo momento (solo se online). */
  currentChannelId: number | null;
  currentSlideId: number | null;
  playerInfo: PlayerInfo | null;
  createdAt: number;
  updatedAt: number;
}

export interface ScreenDetailDto extends ScreenDto {
  currentSlideName: string | null;
  /** Cosa prevede la programmazione adesso. */
  scheduled: {
    channel: { id: number; name: string } | null;
    schedule: { id: number; name: string } | null;
    until: number;
  };
  scheduleCount: number;
  recentErrors: { at: number; message: string; slideId?: number }[];
}

export const screensListQuerySchema = listQuerySchema([
  'name',
  'location',
  'lastSeenAt',
  'status',
]).extend({
  status: z.enum(['online', 'offline']).optional(),
  channelId: z.coerce.number().int().positive().optional(),
});

export const screenCommandSchema = z.object({ command: z.enum(SCREEN_COMMANDS) });

export const screensBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({
      type: z.literal('setDefaultChannel'),
      channelId: z.number().int().positive().nullable(),
    }),
    z.object({ type: z.literal('command'), command: z.enum(SCREEN_COMMANDS) }),
    z.object({ type: z.literal('delete') }),
  ]),
});
export type ScreensBulkInput = z.input<typeof screensBulkSchema>;

export interface StatsDto {
  screens: { total: number; online: number };
  channels: number;
  slides: number;
  media: { count: number; bytes: number };
}

/** Indirizzo del player di uno schermo. */
export function playerPath(publicKey: string): string {
  return `/play/${publicKey}`;
}
