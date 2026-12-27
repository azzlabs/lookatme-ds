import {
  dataSourceKey,
  defaultWidgetConfig,
  widgetDataSource,
  type ManifestItem,
  type RenderSlideDto,
  type WidgetConfig,
  type WidgetDataEnvelope,
  type WordPressData,
  type WordPressPost,
} from '@lookatme/shared';
import { describe, expect, it } from 'vitest';
import { dataSourcesFor, expandItems, realId, virtualId } from './expand.js';
import { setLanguage, t } from '../../lib/i18n.js';
import { fitFont, formatWidgetDate, wordpressPosts } from './layout.js';

const post = (id: number, image = true): WordPressPost => ({
  id,
  title: `Articolo ${id}`,
  link: `https://blog.example/${id}`,
  date: '2026-11-10T10:00:00Z',
  excerpt: 'Riassunto',
  content: 'Testo',
  author: 'Redazione',
  categories: [],
  image: image
    ? { url: `https://blog.example/${id}.jpg`, alt: '', sizes: {}, width: null, height: null }
    : null,
});

const wpConfig = (props: Partial<Extract<WidgetConfig, { widget: 'wordpress' }>['props']>) => {
  const base = defaultWidgetConfig('wordpress') as Extract<WidgetConfig, { widget: 'wordpress' }>;
  return {
    ...base,
    props: { ...base.props, siteUrl: 'https://blog.example', ...props },
  } as WidgetConfig;
};

const item = (itemId: number, slideId: number): ManifestItem => ({
  itemId,
  slideId,
  durationMs: 10_000,
  untilEnd: false,
  validFrom: null,
  validTo: null,
});

describe('id virtuali', () => {
  it('sono negativi e reversibili', () => {
    expect(virtualId(12, 0)).toBe(-12001);
    expect(virtualId(12, 4)).toBe(-12005);
    expect(realId(virtualId(12, 4))).toBe(12);
    expect(realId(virtualId(1, 998))).toBe(1);
    expect(realId(7)).toBe(7);
  });
});

describe('expandItems', () => {
  const data: WordPressData = {
    site: { name: 'Blog', url: 'https://blog.example' },
    posts: [post(1), post(2, false), post(3)],
  };
  const getter =
    (config: WidgetConfig, d: unknown) =>
    (key: string): WidgetDataEnvelope | undefined =>
      key === dataSourceKey(widgetDataSource(config)!)
        ? { data: d, fetchedAt: 0, error: null }
        : undefined;

  it('espande WordPress in modalità articolo: un elemento per articolo', () => {
    const config = wpConfig({ mode: 'article', count: 5 });
    const slides: Record<number, RenderSlideDto> = {
      5: { id: 5, type: 'widget', config },
      6: { id: 6, type: 'image', config: { mediaId: 1 } as never },
    };
    const out = expandItems([item(1, 5), item(2, 6)], slides, getter(config, data));
    expect(out.items.map((i) => [i.itemId, i.slideId])).toEqual([
      [-1001, -5001],
      [-1002, -5002],
      [-1003, -5003],
      [2, 6],
    ]);
    expect(out.items.every((i) => i.durationMs === 10_000)).toBe(true);
    const second = out.slides[-5002]!.config as Extract<WidgetConfig, { widget: 'wordpress' }>;
    expect(second.props.postIndex).toBe(1);
    expect(out.slides[6]).toBe(slides[6]);
  });

  it('in modalità immagine con "salta" esclude gli articoli senza immagine', () => {
    const config = wpConfig({ mode: 'image', fallback: 'skip' });
    const slides = { 5: { id: 5, type: 'widget', config } as RenderSlideDto };
    const out = expandItems([item(1, 5)], slides, getter(config, data));
    expect(out.items).toHaveLength(2);
  });

  it("senza dati o in modalità elenco l'elemento resta com'è", () => {
    const list = wpConfig({ mode: 'list' });
    const items = [item(1, 5)];
    const slides = { 5: { id: 5, type: 'widget', config: list } as RenderSlideDto };
    expect(expandItems(items, slides, getter(list, data)).items).toBe(items);
    const article = wpConfig({ mode: 'article' });
    const slides2 = { 5: { id: 5, type: 'widget', config: article } as RenderSlideDto };
    expect(expandItems(items, slides2, () => undefined).items).toBe(items);
  });

  it('elenca le sorgenti dati senza duplicati', () => {
    const config = wpConfig({});
    const refs = dataSourcesFor([
      { id: 1, type: 'widget', config },
      { id: 2, type: 'widget', config },
      { id: 3, type: 'widget', config: defaultWidgetConfig('clock') },
    ]);
    expect(refs).toHaveLength(1);
    expect(refs[0]!.source).toBe('wordpress');
  });
});

describe('utilità di impaginazione', () => {
  it('fitFont rispetta il limite più stretto', () => {
    expect(fitFont(0, 100, 0.5, 5)).toBe(0);
    expect(fitFont(1000, 100, 0.5, 5)).toBe(50);
    expect(fitFont(100, 1000, 0.5, 10)).toBeCloseTo(100 / 5.6);
    expect(fitFont(1000, 100, 0.5, 5, 2)).toBe(100);
  });

  it('formatWidgetDate usa il fuso e la maiuscola iniziale', () => {
    const ms = Date.parse('2026-11-15T23:30:00Z');
    expect(formatWidgetDate(ms, 'Europe/Rome', 'long')).toBe('Monday 16 November');
    expect(formatWidgetDate(ms, 'UTC', 'short')).toBe('15/11/2026');
  });

  it('formatWidgetDate follows the current language', () => {
    setLanguage('it', { reload: false });
    try {
      const ms = Date.parse('2026-11-15T23:30:00Z');
      expect(formatWidgetDate(ms, 'Europe/Rome', 'long')).toBe('Lunedì 16 novembre');
      expect(t('common.cancel')).toBe('Annulla');
    } finally {
      setLanguage('en', { reload: false });
    }
  });

  it('wordpressPosts limita il numero di articoli', () => {
    const config = wpConfig({ count: 2 }) as Extract<WidgetConfig, { widget: 'wordpress' }>;
    expect(
      wordpressPosts(config.props, {
        site: { name: '', url: '' },
        posts: [post(1), post(2), post(3)],
      }),
    ).toHaveLength(2);
  });
});
