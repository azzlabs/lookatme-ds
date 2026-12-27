import type { CompositionConfig, LayerContent, SlideType } from './slides.js';
import type { WidgetConfig } from './widgets.js';

/** Any slide, in the minimal shape needed by the helpers below. */
interface AnySlide {
  type: SlideType;
  config: unknown;
}

const layersOf = (s: AnySlide) =>
  s.type === 'composition' ? (s.config as CompositionConfig).layers : [];

/** Media used by a composition: canvas background and image/video layers. */
export function compositionMediaIds(config: CompositionConfig): number[] {
  const ids = new Set<number>();
  if (config.canvas.background.mediaId) ids.add(config.canvas.background.mediaId);
  for (const l of config.layers) {
    if (l.content.type === 'image' || l.content.type === 'video') ids.add(l.content.mediaId);
  }
  return [...ids];
}

/** Directly included slides (`slide` layers). */
export function includedSlideIds(slide: AnySlide): number[] {
  return [
    ...new Set(
      layersOf(slide).flatMap((l) => (l.content.type === 'slide' ? [l.content.slideId] : [])),
    ),
  ];
}

/** Widget configs of a slide (the slide itself or its layers). */
export function widgetConfigsOf(slide: AnySlide): WidgetConfig[] {
  if (slide.type === 'widget') return [slide.config as WidgetConfig];
  return layersOf(slide).flatMap((l) =>
    l.content.type === 'widget'
      ? [{ widget: l.content.widget, props: l.content.props } as WidgetConfig]
      : [],
  );
}

/** A layer's content as the config of a slide of the matching type. */
export function layerAsSlideConfig(content: LayerContent): unknown {
  const { type: _type, ...rest } = content;
  return rest;
}

/** Layer type labels. */
export const LAYER_TYPE_LABELS: Record<LayerContent['type'], string> = {
  image: 'Immagine',
  video: 'Video',
  widget: 'Widget',
  frame: 'Webpage',
  text: 'Testo',
  shape: 'Forma',
  slide: 'Slide',
};
