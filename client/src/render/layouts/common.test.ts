import { describe, expect, it } from 'vitest';
import { advanceStrip, cellSlide, chunk, itemAt, stripLayout } from './common.js';

describe('striscia dello scroll', () => {
  const { starts, total } = stripLayout([100, 200, 50], 10);

  it('posizioni e lunghezza con gli spazi', () => {
    expect(starts).toEqual([0, 110, 320]);
    expect(total).toBe(380);
  });

  it('scorre in ciclo continuo', () => {
    expect(advanceStrip(0, 50, starts, total, false)).toEqual({ pos: 50, stopped: null });
    expect(advanceStrip(370, 20, starts, total, false).pos).toBe(10);
  });

  it("con la pausa si ferma all'inizio della slide successiva", () => {
    expect(advanceStrip(100, 30, starts, total, true)).toEqual({ pos: 110, stopped: 1 });
    // Crossing the end of the strip it stops on the first slide.
    expect(advanceStrip(370, 30, starts, total, true)).toEqual({ pos: 0, stopped: 0 });
    // Already stopped on a start: it moves on without stopping there again.
    expect(advanceStrip(110, 5, starts, total, true)).toEqual({ pos: 115, stopped: null });
  });

  it("elemento all'inizio dell'area", () => {
    expect(itemAt(0, starts)).toBe(0);
    expect(itemAt(109, starts)).toBe(0);
    expect(itemAt(110, starts)).toBe(1);
    expect(itemAt(379, starts)).toBe(2);
  });
});

describe('griglia', () => {
  it('pagine', () => {
    expect(chunk([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]]);
    expect(chunk([], 4)).toEqual([]);
  });

  it('nelle celle i video sono muti e ripetono, con adattamento della griglia', () => {
    const v = cellSlide(
      {
        id: 1,
        type: 'video',
        config: {
          mediaId: 3,
          fit: 'cover',
          muted: false,
          loop: false,
          playUntilEnd: true,
        } as never,
      },
      'contain',
    );
    expect(v.config).toMatchObject({
      fit: 'contain',
      muted: true,
      loop: true,
      playUntilEnd: false,
    });
    const w = { id: 2, type: 'widget' as const, config: { widget: 'clock', props: {} } as never };
    expect(cellSlide(w, 'cover')).toBe(w);
  });
});
