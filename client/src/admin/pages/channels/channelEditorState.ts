import {
  effectiveDurationMs,
  playsUntilEnd,
  type ChannelDetailDto,
  type ChannelItemInput,
  type ManifestChannel,
  type RenderMediaDto,
  type RenderSlideDto,
  type SlideDto,
  type ChannelLayout,
  type LayoutOptions,
} from '@lookatme/shared';

/** Elemento del canale nell'editor (modifiche locali fino al salvataggio). */
export interface EditorItem {
  key: string;
  slide: SlideDto;
  durationMs: number | null;
  isEnabled: boolean;
  validFrom: number | null;
  validTo: number | null;
}

let seq = 0;
export const newKey = () => `it${++seq}`;

export const fromDetail = (c: ChannelDetailDto): EditorItem[] =>
  c.items.map((i) => ({
    key: newKey(),
    slide: i.slide,
    durationMs: i.durationMs,
    isEnabled: i.isEnabled,
    validFrom: i.validFrom,
    validTo: i.validTo,
  }));

export const fromSlide = (slide: SlideDto): EditorItem => ({
  key: newKey(),
  slide,
  durationMs: null,
  isEnabled: true,
  validFrom: null,
  validTo: null,
});

export const toInput = (items: EditorItem[]): ChannelItemInput[] =>
  items.map((i) => ({
    slideId: i.slide.id,
    durationMs: i.durationMs,
    isEnabled: i.isEnabled,
    validFrom: i.validFrom,
    validTo: i.validTo,
  }));

export const itemDuration = (i: EditorItem) =>
  effectiveDurationMs(i, i.slide, i.slide.media?.durationMs ?? null);

export const itemUntilEnd = (i: EditorItem) => playsUntilEnd(i, i.slide);

/**
 * "Applica a tutte": imposta la durata sugli elementi indicati. I video che durano fino
 * alla fine vengono lasciati com'erano, salvo `includeVideos`.
 */
export function applyDuration(
  items: EditorItem[],
  durationMs: number,
  keys: Set<string> | null,
  includeVideos: boolean,
): EditorItem[] {
  return items.map((i) => {
    if (keys && !keys.has(i.key)) return i;
    if (!includeVideos && itemUntilEnd(i)) return i;
    return { ...i, durationMs };
  });
}

/** Totale di un giro (solo elementi attivi). */
export const totalDuration = (items: EditorItem[]) =>
  items.filter((i) => i.isEnabled).reduce((sum, i) => sum + itemDuration(i), 0);

/** Canale "da manifest" con le modifiche locali, per l'anteprima. */
export function toPreviewChannel(
  id: number,
  name: string,
  background: string,
  layout: ChannelLayout,
  options: LayoutOptions,
  items: EditorItem[],
): {
  channel: ManifestChannel;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
} {
  const slides: Record<number, RenderSlideDto> = {};
  const media: Record<number, RenderMediaDto> = {};
  const enabled = items.filter((i) => i.isEnabled);
  for (const i of enabled) {
    slides[i.slide.id] = { id: i.slide.id, type: i.slide.type, config: i.slide.config };
    if (i.slide.media) media[i.slide.media.id] = i.slide.media;
  }
  return {
    channel: {
      id,
      name,
      layout,
      layoutOptions: options,
      background,
      items: enabled.map((i, n) => ({
        itemId: n + 1,
        slideId: i.slide.id,
        durationMs: itemDuration(i),
        untilEnd: itemUntilEnd(i),
        validFrom: i.validFrom,
        validTo: i.validTo,
      })),
    },
    slides,
    media,
  };
}
