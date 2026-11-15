import { z } from 'zod';
import { bulkSelectionSchema, csvParam, listQuerySchema } from './api.js';
import { durationMsSchema, type SlideDto } from './slides.js';
import { colorSchema } from './tags.js';

/**
 * Layout dei canali (vedi specs/07-canali.md). `scroll` e `grid` arrivano in M7.
 */
export const CHANNEL_LAYOUTS = ['slideshow'] as const;
export type ChannelLayout = (typeof CHANNEL_LAYOUTS)[number];

export const CHANNEL_LAYOUT_LABELS: Record<ChannelLayout, string> = {
  slideshow: 'Slideshow',
};

export const TRANSITIONS = [
  'none',
  'fade',
  'slide-left',
  'slide-right',
  'slide-up',
  'slide-down',
  'push-left',
  'push-up',
  'zoom-in',
  'zoom-out',
  'flip',
] as const;
export type Transition = (typeof TRANSITIONS)[number];

export const TRANSITION_LABELS: Record<Transition, string> = {
  none: 'Nessuna',
  fade: 'Dissolvenza',
  'slide-left': 'Scorrimento da destra',
  'slide-right': 'Scorrimento da sinistra',
  'slide-up': 'Scorrimento dal basso',
  'slide-down': "Scorrimento dall'alto",
  'push-left': 'Spinta verso sinistra',
  'push-up': "Spinta verso l'alto",
  'zoom-in': 'Zoom in entrata',
  'zoom-out': 'Zoom in uscita',
  flip: 'Rotazione',
};

export const EASINGS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] as const;

export const slideshowOptionsSchema = z.object({
  transition: z.enum(TRANSITIONS).default('fade'),
  transitionMs: z.number().int().min(0).max(3000).default(800),
  easing: z.enum(EASINGS).default('ease-in-out'),
  order: z.enum(['sequential', 'shuffle']).default('sequential'),
  kenBurns: z.boolean().default(false),
  showProgress: z.boolean().default(false),
});
export type SlideshowOptions = z.output<typeof slideshowOptionsSchema>;

export const channelLayoutSchema = z.discriminatedUnion('layout', [
  z.object({
    layout: z.literal('slideshow'),
    layoutOptions: slideshowOptionsSchema.default(slideshowOptionsSchema.parse({})),
  }),
]);
export type ChannelLayoutConfig = z.output<typeof channelLayoutSchema>;

/** Slug: minuscole, numeri e trattini. */
export const slugSchema = z
  .string()
  .trim()
  .min(1, 'Lo slug è obbligatorio')
  .max(60, 'Massimo 60 caratteri')
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, 'Solo lettere minuscole, numeri e trattini');

/** "Menù Colazione!" → "menu-colazione". */
export function slugify(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/g, '');
}

export const channelInputSchema = z
  .object({
    name: z.string().trim().min(1, 'Il nome è obbligatorio').max(100, 'Massimo 100 caratteri'),
    slug: slugSchema,
    description: z.string().trim().max(500).default(''),
    background: colorSchema.default('#000000'),
  })
  .and(channelLayoutSchema);
export type ChannelInput = z.input<typeof channelInputSchema>;

export const channelItemInputSchema = z
  .object({
    id: z.number().int().positive().optional(),
    slideId: z.number().int().positive(),
    /** null = durata predefinita della slide (o del video, se "fino alla fine"). */
    durationMs: durationMsSchema.nullable().default(null),
    isEnabled: z.boolean().default(true),
    validFrom: z.number().int().nullable().default(null),
    validTo: z.number().int().nullable().default(null),
  })
  .refine((i) => i.validFrom === null || i.validTo === null || i.validFrom < i.validTo, {
    message: 'La fine della validità deve essere dopo l’inizio',
    path: ['validTo'],
  });
export type ChannelItemInput = z.input<typeof channelItemInputSchema>;

export const channelItemsInputSchema = z.object({
  items: z.array(channelItemInputSchema).max(2000, 'Massimo 2000 elementi per canale'),
});

export interface ChannelDto {
  id: number;
  name: string;
  slug: string;
  description: string;
  layout: ChannelLayout;
  layoutOptions: SlideshowOptions;
  background: string;
  itemCount: number;
  screenCount: number;
  createdAt: number;
  updatedAt: number;
}

export interface ChannelItemDto {
  id: number;
  slideId: number;
  position: number;
  durationMs: number | null;
  isEnabled: boolean;
  validFrom: number | null;
  validTo: number | null;
  slide: SlideDto;
}

export interface ChannelDetailDto extends ChannelDto {
  items: ChannelItemDto[];
  screens: { id: number; name: string }[];
}

export const channelsListQuerySchema = listQuerySchema([
  'name',
  'layout',
  'itemCount',
  'updatedAt',
]).extend({
  layout: csvParam(z.enum(CHANNEL_LAYOUTS)).optional(),
  screenId: z.coerce.number().int().positive().optional(),
});

export const channelsBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: z.discriminatedUnion('type', [
    z.object({ type: z.literal('delete') }),
    z.object({ type: z.literal('duplicate') }),
  ]),
});
export type ChannelsBulkInput = z.input<typeof channelsBulkSchema>;

/** La slide video dura quanto il video (nessuna durata esplicita sull'elemento). */
export function playsUntilEnd(
  item: { durationMs: number | null },
  slide: Pick<SlideDto, 'type' | 'config'>,
): boolean {
  return (
    item.durationMs === null &&
    slide.type === 'video' &&
    'playUntilEnd' in slide.config &&
    slide.config.playUntilEnd === true
  );
}

/**
 * Durata effettiva di un elemento: esplicita, poi quella del video (se "fino alla fine"
 * e nota), poi la predefinita della slide.
 */
export function effectiveDurationMs(
  item: { durationMs: number | null },
  slide: Pick<SlideDto, 'type' | 'config' | 'defaultDurationMs'>,
  mediaDurationMs: number | null,
): number {
  if (item.durationMs !== null) return item.durationMs;
  if (playsUntilEnd(item, slide) && mediaDurationMs) return mediaDurationMs;
  return slide.defaultDurationMs;
}

/** L'elemento è valido nell'istante indicato (finestra di validità). */
export function isItemValidAt(
  item: { validFrom: number | null; validTo: number | null },
  at: number,
): boolean {
  return (
    (item.validFrom === null || at >= item.validFrom) &&
    (item.validTo === null || at < item.validTo)
  );
}
