import type { CompositionConfig, LayerContent, SlideType } from './slides.js';
import type { WidgetConfig } from './widgets.js';

/** Una slide qualsiasi, nella forma minima che serve agli aiuti qui sotto. */
interface AnySlide {
  type: SlideType;
  config: unknown;
}

const layersOf = (s: AnySlide) =>
  s.type === 'composition' ? (s.config as CompositionConfig).layers : [];

/** Media usati da una composizione: sfondo della tela e livelli immagine/video. */
export function compositionMediaIds(config: CompositionConfig): number[] {
  const ids = new Set<number>();
  if (config.canvas.background.mediaId) ids.add(config.canvas.background.mediaId);
  for (const l of config.layers) {
    if (l.content.type === 'image' || l.content.type === 'video') ids.add(l.content.mediaId);
  }
  return [...ids];
}

/** Slide incluse direttamente (livelli `slide`). */
export function includedSlideIds(slide: AnySlide): number[] {
  return [
    ...new Set(
      layersOf(slide).flatMap((l) => (l.content.type === 'slide' ? [l.content.slideId] : [])),
    ),
  ];
}

/** Configurazioni dei widget di una slide (la slide stessa o i suoi livelli). */
export function widgetConfigsOf(slide: AnySlide): WidgetConfig[] {
  if (slide.type === 'widget') return [slide.config as WidgetConfig];
  return layersOf(slide).flatMap((l) =>
    l.content.type === 'widget'
      ? [{ widget: l.content.widget, props: l.content.props } as WidgetConfig]
      : [],
  );
}

/** Contenuto di un livello come config di una slide del tipo corrispondente. */
export function layerAsSlideConfig(content: LayerContent): unknown {
  const { type: _type, ...rest } = content;
  return rest;
}

/** Etichette dei tipi di livello. */
export const LAYER_TYPE_LABELS: Record<LayerContent['type'], string> = {
  image: 'Immagine',
  video: 'Video',
  widget: 'Widget',
  frame: 'Pagina web',
  text: 'Testo',
  shape: 'Forma',
  slide: 'Slide',
};
