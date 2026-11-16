import { z } from 'zod';
import { boolParam, bulkSelectionSchema, csvParam, dateParam, listQuerySchema } from './api.js';
import type { RenderMediaDto } from './media.js';
import { colorSchema, tagRefsSchema, type TagDto } from './tags.js';
import { sanitizeHtml } from './html.js';
import { WIDGET_IDS, widgetConfigSchema } from './widgets.js';

/** Tipi di slide (vedi specs/08-slide.md). */
export const SLIDE_TYPES = ['image', 'video', 'frame', 'widget', 'composition'] as const;
export type SlideType = (typeof SLIDE_TYPES)[number];

export const SLIDE_TYPE_LABELS: Record<SlideType, string> = {
  image: 'Immagine',
  video: 'Video',
  frame: 'Pagina web',
  widget: 'Widget',
  composition: 'Composizione',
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

// ── Composizione (vedi specs/08-slide.md#composition) ───────────────────────

export const COMPOSITION_MAX_LAYERS = 100;
/** Livelli massimi di slide incluse una dentro l'altra. */
export const COMPOSITION_MAX_DEPTH = 3;

const colorOrTransparent = z.string().regex(/^(#[0-9a-fA-F]{6}|transparent)$/, 'Colore non valido');

export const TEXT_FONTS = ['Nunito', 'system-ui', 'Georgia', 'monospace'] as const;

export const textContentSchema = z.object({
  type: z.literal('text'),
  /** HTML ridotto e sanificato (grassetto, corsivo, sottolineato, link, elenchi). */
  html: z.string().max(20_000, 'Testo troppo lungo').default('').transform(sanitizeHtml),
  fontFamily: z.enum(TEXT_FONTS).default('Nunito'),
  /** px sulla tela di riferimento. */
  fontSize: z.number().min(6).max(1000).default(64),
  lineHeight: z.number().min(0.6).max(4).default(1.25),
  color: colorSchema.default('#ffffff'),
  align: z.enum(['left', 'center', 'right', 'justify']).default('left'),
  verticalAlign: z.enum(['top', 'middle', 'bottom']).default('top'),
  padding: z.number().min(0).max(1000).default(16),
  background: colorOrTransparent.default('transparent'),
});

export const SHAPES = ['rect', 'ellipse'] as const;
export const shapeContentSchema = z.object({
  type: z.literal('shape'),
  shape: z.enum(SHAPES).default('rect'),
  fill: colorOrTransparent.default('#4e73df'),
  stroke: colorOrTransparent.default('transparent'),
  strokeWidth: z.number().min(0).max(500).default(0),
  /** Bordo tratteggiato (usato dai segnaposto dello strumento griglia). */
  dashed: z.boolean().default(false),
});

/** Il widget di un livello ha la stessa config di una slide widget, convalidata dal suo schema. */
const widgetLayerContentSchema = z
  .object({
    type: z.literal('widget'),
    widget: z.enum(WIDGET_IDS),
    props: z.record(z.string(), z.unknown()).default({}),
  })
  .transform((v, ctx) => {
    const r = widgetConfigSchema.safeParse({ widget: v.widget, props: v.props });
    if (!r.success) {
      for (const issue of r.error.issues) ctx.addIssue({ ...issue, path: issue.path } as never);
      return z.NEVER;
    }
    return { type: 'widget' as const, ...r.data };
  });

export const layerContentSchema = z.discriminatedUnion('type', [
  imageConfigSchema.extend({ type: z.literal('image') }),
  videoConfigSchema.extend({ type: z.literal('video') }),
  frameConfigSchema.extend({ type: z.literal('frame') }),
  widgetLayerContentSchema,
  textContentSchema,
  shapeContentSchema,
  z.object({
    type: z.literal('slide'),
    slideId: z.number().int().positive('Scegli una slide'),
  }),
]);
export type LayerContent = z.output<typeof layerContentSchema>;
export type LayerContentInput = z.input<typeof layerContentSchema>;
export type LayerType = LayerContent['type'];
export const LAYER_TYPES = ['image', 'video', 'widget', 'frame', 'text', 'shape', 'slide'] as const;

/** Coordinate in percentuale della tela; un livello può uscire in parte dai bordi. */
const percent = z.number().min(-1000).max(1000);

export const layerSchema = z.object({
  id: z.string().regex(/^[A-Za-z0-9_-]{1,32}$/, 'Id del livello non valido'),
  name: z.string().trim().max(100).default(''),
  x: percent,
  y: percent,
  w: z.number().min(0.01).max(1000),
  h: z.number().min(0.01).max(1000),
  rotation: z.number().min(-360).max(360).default(0),
  opacity: z.number().min(0).max(1).default(1),
  zIndex: z.number().int().default(0),
  /** px sulla tela di riferimento. */
  radius: z.number().min(0).max(5000).default(0),
  shadow: z.boolean().default(false),
  hidden: z.boolean().default(false),
  locked: z.boolean().default(false),
  content: layerContentSchema,
});
export type Layer = z.output<typeof layerSchema>;
export type LayerInput = z.input<typeof layerSchema>;

export const canvasSchema = z.object({
  width: z.number().int().min(100).max(7680).default(1920),
  height: z.number().int().min(100).max(7680).default(1080),
  background: z
    .object({
      color: colorOrTransparent.default('#000000'),
      mediaId: z.number().int().positive().nullable().default(null),
      fit: z.enum(FITS).default('cover'),
    })
    .prefault({}),
});

export const compositionConfigSchema = z
  .object({
    canvas: canvasSchema.prefault({}),
    layers: z
      .array(layerSchema)
      .max(COMPOSITION_MAX_LAYERS, `Al massimo ${COMPOSITION_MAX_LAYERS} livelli`)
      .default([]),
  })
  .superRefine((c, ctx) => {
    const seen = new Set<string>();
    c.layers.forEach((l, i) => {
      if (seen.has(l.id)) {
        ctx.addIssue({ code: 'custom', path: ['layers', i, 'id'], message: 'Id duplicato' });
      }
      seen.add(l.id);
    });
  });
export type CompositionConfig = z.output<typeof compositionConfigSchema>;
export type CompositionConfigInput = z.input<typeof compositionConfigSchema>;

export const slideContentSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('image'), config: imageConfigSchema }),
  z.object({ type: z.literal('video'), config: videoConfigSchema }),
  z.object({ type: z.literal('frame'), config: frameConfigSchema }),
  z.object({ type: z.literal('widget'), config: widgetConfigSchema }),
  z.object({ type: z.literal('composition'), config: compositionConfigSchema }),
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
  /** Canali e composizioni che usano la slide; `count` = volte nel canale o livelli. */
  usedBy: { kind: 'channel' | 'composition'; id: number; name: string; count: number }[];
  /** Composizioni che includono la slide, anche indirettamente (non includibili: ciclo). */
  ancestors: number[];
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
  /** Slide incluse dalle composizioni (anche annidate). */
  slides: Record<number, RenderSlideDto>;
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
