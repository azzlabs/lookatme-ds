import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { slideInputSchema } from './slides.js';
import {
  dataSourceKey,
  defaultWidgetConfig,
  weatherDescription,
  widgetConfigSchema,
  widgetDataSource,
  WIDGET_IDS,
  WIDGET_SCHEMAS,
} from './widgets.js';

describe('widgets', () => {
  it('every widget has valid defaults and a JSON Schema with labels', () => {
    for (const id of WIDGET_IDS) {
      expect(widgetConfigSchema.safeParse(defaultWidgetConfig(id)).success).toBe(true);
      const json = z.toJSONSchema(WIDGET_SCHEMAS[id], { io: 'input' }) as {
        properties: Record<string, { title?: string; ui?: string }>;
      };
      for (const [name, field] of Object.entries(json.properties)) {
        if (field.ui !== 'hidden') expect(field.title, `${id}.${name}`).toBeTruthy();
      }
    }
  });

  it('a widget slide is validated like the others', () => {
    const ok = slideInputSchema.safeParse({
      name: 'Orologio',
      type: 'widget',
      config: { widget: 'clock', props: { format: 'HH:mm:ss' } },
    });
    expect(ok.success).toBe(true);
    const bad = slideInputSchema.safeParse({
      name: 'X',
      type: 'widget',
      config: { widget: 'clock', props: { format: 'boh' } },
    });
    expect(bad.success).toBe(false);
  });

  it('stable source key, independent of the parameter order', () => {
    expect(
      dataSourceKey({ source: 'feed', params: { url: 'https://x.it/rss', maxItems: 5 } }),
    ).toBe(dataSourceKey({ source: 'feed', params: { maxItems: 5, url: 'https://x.it/rss' } }));
  });

  it('source only for configured widgets', () => {
    expect(widgetDataSource(defaultWidgetConfig('clock'))).toBeNull();
    expect(widgetDataSource(defaultWidgetConfig('weather'))).toBeNull();
    const w = widgetConfigSchema.parse({
      widget: 'weather',
      props: { location: { name: 'Roma', lat: 41.89193, lon: 12.51133 } },
    });
    expect(widgetDataSource(w)).toEqual({
      source: 'weather',
      params: { lat: 41.89, lon: 12.51, units: 'metric' },
    });
    const wp = widgetConfigSchema.parse({
      widget: 'wordpress',
      props: { siteUrl: 'https://blog.example.com/', categories: [7, 3] },
    });
    expect(widgetDataSource(wp)?.params).toMatchObject({
      site: 'https://blog.example.com',
      categories: '3,7',
    });
  });

  it('describes the weather codes', () => {
    expect(weatherDescription(0)).toEqual({ label: 'weather.clear', icon: 'sun' });
    expect(weatherDescription(63).icon).toBe('rain');
    expect(weatherDescription(95).icon).toBe('storm');
  });
});
