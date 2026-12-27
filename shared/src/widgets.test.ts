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

describe('widget', () => {
  it('ogni widget ha default validi e un JSON Schema con le etichette', () => {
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

  it('una slide widget si valida come le altre', () => {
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

  it("chiave stabile delle sorgenti, indipendente dall'ordine dei parametri", () => {
    expect(
      dataSourceKey({ source: 'feed', params: { url: 'https://x.it/rss', maxItems: 5 } }),
    ).toBe(dataSourceKey({ source: 'feed', params: { maxItems: 5, url: 'https://x.it/rss' } }));
  });

  it('sorgente solo per i widget configurati', () => {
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

  it('descrive i codici meteo', () => {
    expect(weatherDescription(0)).toEqual({ label: 'weather.clear', icon: 'sun' });
    expect(weatherDescription(63).icon).toBe('rain');
    expect(weatherDescription(95).icon).toBe('storm');
  });
});
