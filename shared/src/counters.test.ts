import { describe, expect, it } from 'vitest';
import { counterActionSchema, formatCounterNumber, nextCounterValue } from './counters.js';
import { defaultWidgetConfig, widgetConfigSchema, widgetDataSource } from './widgets.js';

describe('contatori', () => {
  it('prossimo numero con ritorno a 1', () => {
    expect(nextCounterValue(0, null)).toBe(1);
    expect(nextCounterValue(98, 99)).toBe(99);
    expect(nextCounterValue(99, 99)).toBe(1);
    expect(nextCounterValue(150, 99)).toBe(1);
  });

  it('cifre minime', () => {
    expect(formatCounterNumber(7, 3)).toBe('007');
    expect(formatCounterNumber(1234, 3)).toBe('1234');
    expect(formatCounterNumber(7)).toBe('7');
  });

  it('targhetta obbligatoria e corta', () => {
    expect(counterActionSchema.safeParse({ label: '  Sportello 2 ' }).data).toEqual({
      label: 'Sportello 2',
    });
    expect(counterActionSchema.safeParse({ label: '' }).success).toBe(false);
    expect(counterActionSchema.safeParse({ label: 'x'.repeat(41) }).success).toBe(false);
  });

  it('il widget usa la sorgente del contatore scelto', () => {
    expect(widgetDataSource(defaultWidgetConfig('counter'))).toBeNull();
    const config = widgetConfigSchema.parse({ widget: 'counter', props: { counterId: 4 } });
    expect(widgetDataSource(config)).toEqual({ source: 'counter', params: { id: 4 } });
  });
});
