import { z } from 'zod';
import { boolParam, bulkSelectionSchema, csvParam, dateParam, listQuerySchema } from './api.js';
import type { RenderMediaDto } from './media.js';
import { colorSchema, tagRefsSchema, type TagDto } from './tags.js';
import { widgetConfigSchema } from './widgets.js';

/**
 * Tipi di slide (vedi specs/08-slide.md). `composition` arriva con la milestone M6.
 */
export const SLIDE_TYPES = ['image', 'video', 'frame', 'widget'] as const;
export type SlideType = (typeof SLIDE_TYPES)[number];

export const SLIDE_TYPE_LABELS: Record<SlideType, string> = {
  image: 'Immagine',
  video: 'Video',
  frame: 'Pagina web',
  widget: 'Widget',
};

export const FITS = ['cover', 'contain', 'fill', 'none'] as const;
export type Fit = (typeof FITS)[number];

export const FIT_LABELS: Record<Fit, string> = {
  cover: 'Riempi (ritaglia)',
  contain: 'Adatta (bande)',
  fill: 'Deforma',
  none: 'Dimensione originale',
};

export const MIN_DURATION_MS = 1000;
export const MAX_DURATION_MS = 24 * 3600_000;
export const DEFAULT_DURATION_MS = 10_000;

export const durationMsSchema = z
  .number()
  .int()
  .min(MIN_DURATION_MS, 'Durata minima 1 secondo')
  .max(MAX_DURATION_MS, 'Durata massima 24 ore');

const positionSchema = z
  .string()
  .trim()
  .max(40)
  .regex(/^[a-z0-9% .-]*$/i, 'Posizione non valida');

export const imageConfigSchema = z.object({
  mediaId: z.number().int().positive("Scegli un'immagine"),
  fit: z.enum(FITS).default('cover'),
  position: positionSchema.default('center'),
  background: colorSchema.default('#000000'),
});

export const videoConfigSchema = z.object({
  mediaId: z.number().int().positive('Scegli un video'),
  fit: z.enum(FITS).default('cover'),
  position: positionSchema.default('center'),
  background: colorSchema.default('#000000'),
  muted: z.boolean().default(true),
  loop: z.boolean().default(false),
  /** La durata della slide è quella del video. */
  playUntilEnd: z.boolean().default(true),
});

export const frameConfigSchema = z.object({
  url: z
    .url('URL non valido')
    .refine((u) => /^https?:\/\//i.test(u), 'Sono ammessi solo indirizzi http e https'),
  refreshIntervalSec: z.number().int().min(0).max(86_400).default(0),
  zoom: z.number().min(0.25).max(4).default(1),
  transparent: z.boolean().default(false),
  allowScripts: z.boolean().default(true),
  preloadMs: z.number().int().min(0).max(30_000).default(3000),
});

export type ImageConfig = z.output<typeof imageConfigSchema>;
export type VideoConfig = z.output<typeof videoConfigSchema>;
export type FrameConfig = z.output<typeof frameConfigSchema>;

export const slideContentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('image'), config: imageConfigSchema }),
  z.object({ type: z.literal('video'), config: videoConfigSchema }),
  z.object({ type: z.literal('frame'), config: frameConfigSchema }),
  z.object({ type: z.literal('widget'), config: widgetConfigSchema }),
]);
export type SlideContent = z.output<typeof slideContentSchema>;
export type SlideContentInput = z.input<typeof slideContentSchema>;

export const slideNameSchema = z
  .string()
  .trim()
  .min(1, 'Il nome è obbligatorio')
  .max(200, 'Massimo 200 caratteri');

export const slideInputSchema = z
  .object({
    name: slideNameSchema,
    defaultDurationMs: durationMsSchema.default(DEFAULT_DURATION_MS),
  })
  .and(slideContentSchema)
  .and(tagRefsSchema);
export type SlideInput = z.input<typeof slideInputSchema>;

export interface SlideDto {
  id: number;
  name: string;
  type: SlideType;
  config: SlideContent['config'];
  defaultDurationMs: number;
  thumbUrl: string | null;
  importId: number | null;
  tags: TagDto[];
  /** Media principale (immagini e video), per anteprime e durate. */
  media: RenderMediaDto | null;
  createdAt: number;
  updatedAt: number;
}

export interface SlideDetailDto extends Omit<SlideDto, 'media'> {
  media: RenderMediaDto[];
  /** Canali (e da M6 composizioni) che usano la slide; `count` = volte nel canale. */
  usedBy: { kind: 'channel' | 'composition'; id: number; name: string; count: number }[];
}

/** Slide con i riferimenti risolti, pronta per il renderer (stesso formato del manifest). */
export interface RenderSlideDto {
  id: number;
  type: SlideType;
  config: SlideContent['config'];
}

export interface RenderDataDto {
  slide: RenderSlideDto;
  media: Record<number, RenderMediaDto>;
}

/** Id numerico passato come stringa (es. in query string). */
const idString = z
  .string()
  .regex(/^[1-9]\d*$/, 'Id non valido')
  .transform(Number);

export const SLIDE_SORT_FIELDS = [
  'updatedAt',
  'name',
  'type',
  'createdAt',
  'defaultDurationMs',
] as const;

export const slidesListQuerySchema = listQuerySchema(SLIDE_SORT_FIELDS, {
  defaultOrder: 'desc',
}).extend({
  type: csvParam(z.enum(SLIDE_TYPES)).optional(),
  tags: csvParam(idString).optional(),
  tagMode: z.enum(['any', 'all']).default('any'),
  untagged: boolParam.optional(),
  importId: z.coerce.number().int().positive().optional(),
  /** Slide presenti in un canale. */
  channelId: z.coerce.number().int().positive().optional(),
  /** Slide che non sono in nessun canale. */
  unused: boolParam.optional(),
  createdBy: z.coerce.number().int().positive().optional(),
  createdFrom: dateParam.optional(),
  createdTo: dateParam.optional(),
});
export type SlidesListQuery = z.output<typeof slidesListQuerySchema>;

export const slidesBulkActionSchema = z.discriminatedUnion('type', [
  tagRefsSchema.extend({ type: z.literal('addTags') }),
  z.object({ type: z.literal('removeTags'), tagIds: z.array(z.number().int().positive()).min(1) }),
  tagRefsSchema.extend({ type: z.literal('setTags') }),
  z.object({ type: z.literal('setDefaultDuration'), durationMs: durationMsSchema }),
  z.object({
    type: z.literal('setDisplay'),
    fit: z.enum(FITS).optional(),
    background: colorSchema.optional(),
    position: positionSchema.optional(),
  }),
  z.object({ type: z.literal('duplicate'), suffix: z.string().max(40).default(' (copia)') }),
  /** Senza `force` le slide usate nei canali vengono saltate; con `force` vengono prima tolte dai canali. */
  z.object({ type: z.literal('delete'), force: z.boolean().default(false) }),
  z.object({
    type: z.literal('addToChannel'),
    channelId: z.number().int().positive(),
    position: z.enum(['start', 'end']).default('end'),
    durationMs: durationMsSchema.nullable().default(null),
  }),
  z.object({ type: z.literal('removeFromChannel'), channelId: z.number().int().positive() }),
  z.object({ type: z.literal('removeFromAllChannels') }),
]);

export const slidesBulkSchema = z.object({
  selection: bulkSelectionSchema,
  action: slidesBulkActionSchema,
});
export type SlidesBulkInput = z.input<typeof slidesBulkSchema>;
export type SlidesBulkAction = z.input<typeof slidesBulkActionSchema>;

/** Durata in secondi leggibile: 10 s, 1 min 30 s. */
export function formatDuration(ms: number): string {
  const totalSec = Math.round(ms / 100) / 10;
  if (totalSec < 60) return `${totalSec.toLocaleString('it-IT')} s`;
  const min = Math.floor(totalSec / 60);
  const sec = Math.round(totalSec - min * 60);
  if (min < 60) return sec ? `${min} min ${sec} s` : `${min} min`;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return m ? `${h} h ${m} min` : `${h} h`;
}
