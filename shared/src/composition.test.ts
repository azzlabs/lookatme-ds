import { describe, expect, it } from 'vitest';
import { compositionMediaIds, includedSlideIds, widgetConfigsOf } from './composition.js';
import { compositionConfigSchema, slideInputSchema } from './slides.js';

const layer = (id: string, content: Record<string, unknown>, extra = {}) => ({
  id,
  x: 0,
  y: 0,
  w: 50,
  h: 50,
  content,
  ...extra,
});

describe('compositionConfigSchema', () => {
  it('applies canvas and layer defaults', () => {
    const c = compositionConfigSchema.parse({});
    expect(c.canvas).toEqual({
      width: 1920,
      height: 1080,
      background: { color: '#000000', mediaId: null, fit: 'cover' },
    });
    expect(c.layers).toEqual([]);
    const t = compositionConfigSchema.parse({ layers: [layer('a', { type: 'text' })] });
    expect(t.layers[0]).toMatchObject({ rotation: 0, opacity: 1, hidden: false, name: '' });
    expect(t.layers[0]!.content).toMatchObject({ type: 'text', fontSize: 64, html: '' });
  });

  it('sanitizes the text and validates widgets with their schema', () => {
    const c = compositionConfigSchema.parse({
      layers: [
        layer('a', { type: 'text', html: '<b onclick="x">ok</b><script>1</script>' }),
        layer('b', { type: 'widget', widget: 'clock', props: { style: 'analog' } }),
      ],
    });
    expect(c.layers[0]!.content).toMatchObject({ html: '<b>ok</b>' });
    expect(c.layers[1]!.content).toMatchObject({
      type: 'widget',
      widget: 'clock',
      props: { style: 'analog', format: 'HH:mm' },
    });
    const bad = compositionConfigSchema.safeParse({
      layers: [layer('b', { type: 'widget', widget: 'clock', props: { color: 'rosso' } })],
    });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues[0]!.path).toEqual(['layers', 0, 'content', 'props', 'color']);
  });

  it('rejects duplicate ids and invalid contents', () => {
    const dup = compositionConfigSchema.safeParse({
      layers: [layer('a', { type: 'shape' }), layer('a', { type: 'shape' })],
    });
    expect(dup.error!.issues[0]!.path).toEqual(['layers', 1, 'id']);
    const frame = compositionConfigSchema.safeParse({
      layers: [layer('a', { type: 'frame', url: 'javascript:alert(1)' })],
    });
    expect(frame.success).toBe(false);
  });

  it('is accepted as a slide', () => {
    const r = slideInputSchema.safeParse({
      name: 'Hall',
      type: 'composition',
      config: { layers: [layer('a', { type: 'slide', slideId: 3 })] },
    });
    expect(r.success).toBe(true);
  });
});

describe('helpers', () => {
  const config = compositionConfigSchema.parse({
    canvas: { background: { mediaId: 9 } },
    layers: [
      layer('a', { type: 'image', mediaId: 4 }),
      layer('b', { type: 'video', mediaId: 4 }),
      layer('c', { type: 'slide', slideId: 7 }),
      layer('d', { type: 'slide', slideId: 7 }),
      layer('e', { type: 'widget', widget: 'weather', props: {} }),
    ],
  });
  it('media, included slides and widgets', () => {
    expect(compositionMediaIds(config)).toEqual([9, 4]);
    expect(includedSlideIds({ type: 'composition', config })).toEqual([7]);
    expect(widgetConfigsOf({ type: 'composition', config }).map((w) => w.widget)).toEqual([
      'weather',
    ]);
    expect(includedSlideIds({ type: 'image', config: {} })).toEqual([]);
  });
});
