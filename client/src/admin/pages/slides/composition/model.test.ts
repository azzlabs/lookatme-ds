import { compositionConfigSchema } from '@lookatme/shared';
import { describe, expect, it } from 'vitest';
import {
  align,
  boundsOf,
  center,
  distribute,
  fromConfig,
  gridCells,
  presetCells,
  resizeRect,
  rotationFor,
  snapLines,
  snapMove,
  toConfig,
  GRID_PRESETS,
} from './model.js';

const near = (a: number, b: number) => expect(a).toBeCloseTo(b, 6);

describe('conversione px ↔ percentuali', () => {
  it('andata e ritorno, ordine di disegno da zIndex', () => {
    const config = compositionConfigSchema.parse({
      layers: [
        { id: 'a', x: 50, y: 0, w: 50, h: 100, zIndex: 5, content: { type: 'shape' } },
        { id: 'b', x: 0, y: 0, w: 12.3456, h: 10, zIndex: 1, content: { type: 'shape' } },
      ],
    });
    const doc = fromConfig(config);
    expect(doc.layers.map((l) => l.id)).toEqual(['b', 'a']);
    expect(doc.layers[1]).toMatchObject({ x: 960, y: 0, w: 960, h: 1080 });
    const back = toConfig(doc);
    expect(back.layers!.map((l) => [l.id, l.zIndex, l.w])).toEqual([
      ['b', 0, 12.3456],
      ['a', 1, 50],
    ]);
  });
});

describe('ridimensionamento', () => {
  const r = { x: 100, y: 100, w: 200, h: 100 };

  it('angolo in basso a destra: il punto opposto resta fermo', () => {
    const { rect } = resizeRect(r, 0, { x: 1, y: 1 }, { x: 50, y: 20 });
    expect(rect).toEqual({ x: 100, y: 100, w: 250, h: 120 });
    const tl = resizeRect(r, 0, { x: -1, y: -1 }, { x: 50, y: 20 }).rect;
    expect(tl).toEqual({ x: 150, y: 120, w: 150, h: 80 });
  });

  it('mantiene le proporzioni e ridimensiona dal centro', () => {
    const { rect } = resizeRect(r, 0, { x: 1, y: 1 }, { x: 100, y: 0 }, { keepRatio: true });
    expect(rect).toEqual({ x: 100, y: 100, w: 300, h: 150 });
    const c = resizeRect(r, 0, { x: 1, y: 0 }, { x: 10, y: 0 }, { fromCenter: true }).rect;
    expect(c).toEqual({ x: 90, y: 100, w: 220, h: 100 });
  });

  it('con rotazione il bordo opposto resta fermo nel mondo', () => {
    // Ruotato di 90°: la maniglia destra locale punta verso il basso nel mondo.
    const { rect } = resizeRect(r, 90, { x: 1, y: 0 }, { x: 0, y: 40 });
    near(rect.w, 240);
    near(rect.h, 100);
    // Il bordo sinistro locale (in alto nel mondo) non si muove: il centro scende di 20.
    near(center(rect).x, 200);
    near(center(rect).y, 170);
  });

  it('dimensione minima e aggancio dei bordi', () => {
    expect(resizeRect(r, 0, { x: 1, y: 0 }, { x: -500, y: 0 }).rect.w).toBe(4);
    const lines = snapLines({ width: 1920, height: 1080 }, []);
    const { rect, guides } = resizeRect(
      r,
      0,
      { x: 1, y: 0 },
      { x: 655, y: 0 },
      { lines, threshold: 10 },
    );
    expect(rect.x + rect.w).toBe(960);
    expect(guides.x).toEqual([960]);
  });
});

describe('snap, rotazione, allinea, distribuisci', () => {
  it('aggancia al centro della tela o alla griglia', () => {
    const lines = snapLines({ width: 1000, height: 1000 }, [{ x: 700, y: 0, w: 100, h: 100 }]);
    const s = snapMove({ x: 396, y: 10, w: 200, h: 100 }, lines, { threshold: 8 });
    expect(s.dx).toBe(4); // il centro (496) va a 500
    expect(s.guides.x).toEqual([500]);
    const g = snapMove(
      { x: 333, y: 333, w: 10, h: 10 },
      { x: [], y: [] },
      { threshold: 2, grid: 50 },
    );
    expect([g.dx, g.dy]).toEqual([17, 17]);
  });

  it('rotazione con passo e aggancio agli angoli retti', () => {
    const c = { x: 0, y: 0 };
    expect(rotationFor(c, { x: 0, y: -10 }, null)).toBe(0);
    expect(rotationFor(c, { x: 10, y: 0.3 }, null)).toBe(90);
    expect(rotationFor(c, { x: 10, y: -4 }, 15)).toBe(75);
    expect(rotationFor(c, { x: -10, y: 0 }, null)).toBe(-90);
  });

  it('riquadro di un rettangolo ruotato', () => {
    const b = boundsOf({ x: 0, y: 0, w: 100, h: 50 }, 90);
    near(b.w, 50);
    near(b.h, 100);
    near(b.x, 25);
  });

  it('allinea e distribuisce', () => {
    const rects = [
      { x: 0, y: 0, w: 10, h: 10 },
      { x: 50, y: 20, w: 20, h: 10 },
      { x: 100, y: 40, w: 10, h: 10 },
    ];
    expect(align(rects, 'right', { x: 0, y: 0, w: 200, h: 100 }).map((p) => p.x)).toEqual([
      190, 180, 190,
    ]);
    // Spazio totale 110, occupato 40 → due spazi da 35.
    expect(distribute(rects, 'x').map((p) => p.x)).toEqual([0, 45, 100]);
  });
});

describe('strumento griglia', () => {
  it('celle regolari con spazi e margini', () => {
    const cells = gridCells(
      { x: 0, y: 0, w: 1000, h: 500 },
      { cols: 2, rows: 2, gap: 20, margin: 10 },
    );
    expect(cells).toHaveLength(4);
    expect(cells[0]).toEqual({ x: 10, y: 10, w: 480, h: 230 });
    expect(cells[3]).toEqual({ x: 510, y: 260, w: 480, h: 230 });
  });

  it('preset principale + barra laterale', () => {
    const preset = GRID_PRESETS.find((p) => p.id === 'sidebar')!;
    const [main, side] = presetCells({ x: 0, y: 0, w: 1000, h: 500 }, preset.cells, 20, 0);
    expect(main).toEqual({ x: 0, y: 0, w: 690, h: 500 });
    expect(side).toEqual({ x: 710, y: 0, w: 290, h: 500 });
  });
});
