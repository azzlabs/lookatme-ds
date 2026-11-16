import { z } from 'zod';
import { bulkSelectionSchema, csvParam, listQuerySchema } from './api.js';
import { durationMsSchema, type SlideDto } from './slides.js';
import { colorSchema } from './tags.js';

/** Layout dei canali (vedi specs/07-canali.md). */
export const CHANNEL_LAYOUTS = ['slideshow', 'scroll', 'grid'] as const;
export type ChannelLayout = (typeof CHANNEL_LAYOUTS)[number];

export const CHANNEL_LAYOUT_LABELS: Record<ChannelLayout, string> = {
  slideshow: 'Slideshow',
  scroll: 'Scorrimento',
  grid: 'Griglia',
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

export const SCROLL_DIRECTIONS = ['up', 'down', 'left', 'right'] as const;

export const scrollOptionsSchema = z.object({
  direction: z.enum(SCROLL_DIRECTIONS).default('up'),
  /** px al secondo sulla risoluzione di riferimento. */
  speed: z.number().min(5).max(2000).default(60),
  gap: z.number().int().min(0).max(1000).default(0),
  itemSize: z.enum(['fit', 'fixed']).default('fit'),
  itemSizePx: z.number().int().min(50).max(8000).default(540),
  /** Pausa (ms) quando una slide è inquadrata all'inizio dell'area; 0 = scorrimento continuo. */
  pauseOnEachMs: z.number().int().min(0).max(600_000).default(0),
});
export type ScrollOptions = z.output<typeof scrollOptionsSchema>;

const colorOrTransparent = z.string().regex(/^(#[0-9a-fA-F]{6}|transparent)$/, 'Colore non valido');

export const GRID_OVERFLOWS = ['paginate', 'rotate-cells'] as const;

export const gridOptionsSchema = z.object({
  columns: z.number().int().min(1).max(6).default(2),
  rows: z.number().int().min(1).max(6).default(2),
  gap: z.number().int().min(0).max(400).default(16),
  padding: z.number().int().min(0).max(400).default(16),
  cellBackground: colorOrTransparent.default('transparent'),
  cellRadius: z.number().int().min(0).max(400).default(0),
  fit: z.enum(['cover', 'contain']).default('cover'),
  overflow: z.enum(GRID_OVERFLOWS).default('paginate'),
  pageDurationMs: z.number().int().min(1000).max(3_600_000).default(15_000),
  transition: z.enum(TRANSITIONS).default('fade'),
  transitionMs: z.number().int().min(0).max(3000).default(800),
});
export type GridOptions = z.output<typeof gridOptionsSchema>;

export type LayoutOptions = SlideshowOptions | ScrollOptions | GridOptions;

export const LAYOUT_OPTIONS_SCHEMAS = {
  slideshow: slideshowOptionsSchema,
  scroll: scrollOptionsSchema,
  grid: gridOptionsSchema,
} as const;

/** Opzioni predefinite di un layout (es. quando si cambia layout). */
export const defaultLayoutOptions = (layout: ChannelLayout): LayoutOptions =>
  LAYOUT_OPTIONS_SCHEMAS[layout].parse({});

export const channelLayoutSchema = z.discriminatedUnion('layout', [
  z.object({ layout: z.literal('slideshow'), layoutOptions: slideshowOptionsSchema.prefault({}) }),
  z.object({ layout: z.literal('scroll'), layoutOptions: scrollOptionsSchema.prefault({}) }),
  z.object({ layout: z.literal('grid'), layoutOptions: gridOptionsSchema.prefault({}) }),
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
  /** Opzioni del layout (lo schema dipende da `layout`). */
  layoutOptions: LayoutOptions;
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
