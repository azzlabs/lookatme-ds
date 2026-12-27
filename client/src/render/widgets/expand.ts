import {
  dataSourceKey,
  widgetConfigsOf,
  widgetDataSource,
  type DataSourceRef,
  type ManifestItem,
  type RenderSlideDto,
  type WidgetConfig,
  type WidgetDataEnvelope,
} from '@lookatme/shared';
import { expandWidget } from './registry.js';

/** At most this many virtual items per real item. */
const MAX_PARTS = 999;

/**
 * Virtual (negative) ids of expanded items: part `i` of slide `id` becomes
 * `-(id*1000 + i + 1)`, so they are never confused with real ids.
 */
export const virtualId = (id: number, part: number) => -(id * 1000 + part + 1);
/** Real id of a possibly virtual id. */
export const realId = (id: number) => (id < 0 ? Math.floor((-id - 1) / 1000) : id);

/** Data sources used by the widgets of the given slides. */
export function dataSourcesFor(slides: Iterable<RenderSlideDto>): DataSourceRef[] {
  const out = new Map<string, DataSourceRef>();
  for (const s of slides) {
    for (const w of widgetConfigsOf(s)) {
      const ref = widgetDataSource(w);
      if (ref) out.set(dataSourceKey(ref), ref);
    }
  }
  return [...out.values()];
}

/**
 * Expands the channel items whose widgets become several slides (see specs/10-widgets.md):
 * each part has the same duration as the original item. Without data the item stays as is.
 */
export function expandItems(
  items: ManifestItem[],
  slides: Record<number, RenderSlideDto>,
  getData: (key: string) => WidgetDataEnvelope | undefined,
): { items: ManifestItem[]; slides: Record<number, RenderSlideDto> } {
  let changed = false;
  const outItems: ManifestItem[] = [];
  const outSlides: Record<number, RenderSlideDto> = { ...slides };
  for (const item of items) {
    const slide = slides[item.slideId];
    const config = slide?.type === 'widget' ? (slide.config as WidgetConfig) : null;
    const ref = config ? widgetDataSource(config) : null;
    const data = ref ? getData(dataSourceKey(ref))?.data : undefined;
    const parts = config && data ? expandWidget(config, data) : null;
    if (!parts?.length) {
      outItems.push(item);
      continue;
    }
    changed = true;
    parts.slice(0, MAX_PARTS).forEach((cfg, i) => {
      const slideId = virtualId(item.slideId, i);
      outSlides[slideId] = { id: slideId, type: 'widget', config: cfg };
      outItems.push({ ...item, itemId: virtualId(item.itemId, i), slideId });
    });
  }
  return changed ? { items: outItems, slides: outSlides } : { items, slides };
}
