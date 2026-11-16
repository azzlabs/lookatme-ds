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

/** Al massimo tanti elementi virtuali per elemento reale. */
const MAX_PARTS = 999;

/**
 * Id virtuali (negativi) degli elementi espansi: la parte `i` della slide `id` diventa
 * `-(id*1000 + i + 1)`, così non si confondono mai con gli id reali.
 */
export const virtualId = (id: number, part: number) => -(id * 1000 + part + 1);
/** Id reale di un id eventualmente virtuale. */
export const realId = (id: number) => (id < 0 ? Math.floor((-id - 1) / 1000) : id);

/** Sorgenti dati usate dai widget delle slide indicate. */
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
 * Espande gli elementi di un canale i cui widget diventano più slide (vedi specs/10-widget.md):
 * ogni parte ha la stessa durata dell'elemento originale. Senza dati l'elemento resta com'è.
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
