import {
  htmlToText,
  type CompositionConfig,
  type CompositionConfigInput,
  type Layer,
  type LayerContent,
} from '@lookatme/shared';
import { layerRect, layersInPaintOrder, type Rect } from '../../../../render/composition/style.js';
import { t } from '../../../../lib/i18n.js';

/**
 * Composition editor model (see specs/09-composition-editor.md).
 * While editing, coordinates are in px of the reference canvas; they are converted
 * to percentages only on save. The array order is the drawing order
 * (index 0 = bottom).
 */
export type EditorLayer = Omit<Layer, 'x' | 'y' | 'w' | 'h' | 'zIndex'> & Rect;

export interface EditorDoc {
  canvas: CompositionConfig['canvas'];
  layers: EditorLayer[];
}

export type { Rect };

const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

export function fromConfig(config: CompositionConfig): EditorDoc {
  return {
    canvas: config.canvas,
    layers: layersInPaintOrder(config.layers).map(({ x, y, w, h, zIndex: _z, ...rest }) => ({
      ...rest,
      ...layerRect({ x, y, w, h }, config.canvas),
    })),
  };
}

export function toConfig(doc: EditorDoc): CompositionConfigInput {
  const { width, height } = doc.canvas;
  return {
    canvas: doc.canvas,
    layers: doc.layers.map(({ x, y, w, h, ...rest }, i) => ({
      ...rest,
      x: round((x / width) * 100, 4),
      y: round((y / height) * 100, 4),
      w: Math.max(0.01, round((w / width) * 100, 4)),
      h: Math.max(0.01, round((h / height) * 100, 4)),
      zIndex: i,
    })) as CompositionConfigInput['layers'],
  };
}

export const newLayerId = () =>
  Math.random().toString(36).slice(2, 8) + Date.now().toString(36).slice(-4);

/** Automatic name of a layer from its content. */
export function autoName(content: LayerContent): string {
  if (content.type === 'widget') return t(`widgets.${content.widget}.name`);
  if (content.type === 'text') {
    const t = htmlToText(content.html).split('\n')[0]?.trim();
    if (t) return t.length > 30 ? `${t.slice(0, 30)}…` : t;
  }
  return t(`layerTypes.${content.type}`);
}

export const layerName = (l: EditorLayer) => l.name || autoName(l.content);

export function makeLayer(content: LayerContent, rect: Rect, name = ''): EditorLayer {
  return {
    id: newLayerId(),
    name,
    ...rect,
    rotation: 0,
    opacity: 1,
    radius: 0,
    shadow: false,
    hidden: false,
    locked: false,
    content,
  };
}

// ── Geometry ─────────────────────────────────────────────────────────────────

export interface Point {
  x: number;
  y: number;
}

const rad = (deg: number) => (deg * Math.PI) / 180;
export const rotatePoint = (p: Point, deg: number): Point => {
  const c = Math.cos(rad(deg));
  const s = Math.sin(rad(deg));
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
};
export const center = (r: Rect): Point => ({ x: r.x + r.w / 2, y: r.y + r.h / 2 });

/** Axis-aligned box containing the rotated rectangle. */
export function boundsOf(r: Rect, rotation = 0): Rect {
  if (!rotation) return r;
  const c = center(r);
  const pts = [
    { x: -r.w / 2, y: -r.h / 2 },
    { x: r.w / 2, y: -r.h / 2 },
    { x: r.w / 2, y: r.h / 2 },
    { x: -r.w / 2, y: r.h / 2 },
  ].map((p) => rotatePoint(p, rotation));
  const xs = pts.map((p) => p.x + c.x);
  const ys = pts.map((p) => p.y + c.y);
  return {
    x: Math.min(...xs),
    y: Math.min(...ys),
    w: Math.max(...xs) - Math.min(...xs),
    h: Math.max(...ys) - Math.min(...ys),
  };
}

export function unionRect(rects: Rect[]): Rect | null {
  if (!rects.length) return null;
  const x = Math.min(...rects.map((r) => r.x));
  const y = Math.min(...rects.map((r) => r.y));
  return {
    x,
    y,
    w: Math.max(...rects.map((r) => r.x + r.w)) - x,
    h: Math.max(...rects.map((r) => r.y + r.h)) - y,
  };
}

export const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;

/** Normalizes a rectangle drawn in any direction. */
export const rectFromPoints = (a: Point, b: Point): Rect => ({
  x: Math.min(a.x, b.x),
  y: Math.min(a.y, b.y),
  w: Math.abs(a.x - b.x),
  h: Math.abs(a.y - b.y),
});

// ── Snap ────────────────────────────────────────────────────────────────────

export interface Guides {
  x: number[];
  y: number[];
}

export interface SnapOptions {
  /** Maximum snapping distance in canvas px. */
  threshold: number;
  /** Grid step (px), if enabled. */
  grid?: number | null;
}

/** Snap lines: edges and center of the canvas and of the other layers. */
export function snapLines(canvas: { width: number; height: number }, others: Rect[]): Guides {
  const x = [0, canvas.width / 2, canvas.width];
  const y = [0, canvas.height / 2, canvas.height];
  for (const r of others) {
    x.push(r.x, r.x + r.w / 2, r.x + r.w);
    y.push(r.y, r.y + r.h / 2, r.y + r.h);
  }
  return { x, y };
}

function nearest(values: number[], lines: number[], threshold: number) {
  let best: { delta: number; line: number } | null = null;
  for (const v of values) {
    for (const line of lines) {
      const d = line - v;
      if (Math.abs(d) <= threshold && (!best || Math.abs(d) < Math.abs(best.delta))) {
        best = { delta: d, line };
      }
    }
  }
  return best;
}

/**
 * Snaps the movement of a box: first to the lines (edges/centers), then to the grid.
 * Returns the correction to apply and the guides to show.
 */
export function snapMove(box: Rect, lines: Guides, opts: SnapOptions) {
  const xs = [box.x, box.x + box.w / 2, box.x + box.w];
  const ys = [box.y, box.y + box.h / 2, box.y + box.h];
  const sx = nearest(xs, lines.x, opts.threshold);
  const sy = nearest(ys, lines.y, opts.threshold);
  let dx = sx?.delta ?? 0;
  let dy = sy?.delta ?? 0;
  if (!sx && opts.grid) dx = Math.round(box.x / opts.grid) * opts.grid - box.x;
  if (!sy && opts.grid) dy = Math.round(box.y / opts.grid) * opts.grid - box.y;
  return { dx, dy, guides: { x: sx ? [sx.line] : [], y: sy ? [sy.line] : [] } };
}

// ── Resize and rotation ─────────────────────────────────────────────────────

/** Handle: -1/0/1 on the local axes (e.g. {x: 1, y: 1} = bottom-right corner). */
export interface Handle {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

export const HANDLES: Handle[] = [
  { x: -1, y: -1 },
  { x: 0, y: -1 },
  { x: 1, y: -1 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
  { x: -1, y: 1 },
  { x: -1, y: 0 },
];

export const MIN_SIZE = 4;

/**
 * New rectangle when dragging a handle by `delta` (canvas px, world axes).
 * Works with a rotated layer too: the point opposite the handle stays fixed
 * (or the center, with `fromCenter`).
 */
export function resizeRect(
  start: Rect,
  rotation: number,
  handle: Handle,
  delta: Point,
  opts: {
    keepRatio?: boolean;
    fromCenter?: boolean;
    lines?: Guides | null;
    threshold?: number;
  } = {},
): { rect: Rect; guides: Guides } {
  const local = rotatePoint(delta, -rotation);
  const k = opts.fromCenter ? 2 : 1;
  let w = start.w + handle.x * local.x * k;
  let h = start.h + handle.y * local.y * k;
  const guides: Guides = { x: [], y: [] };

  // Snapping of the moved edges (only without rotation and without locked proportions).
  if (opts.lines && !rotation && !opts.keepRatio && !opts.fromCenter) {
    const t = opts.threshold ?? 0;
    if (handle.x) {
      const edge = handle.x > 0 ? start.x + w : start.x + start.w - w;
      const s = nearest([edge], opts.lines.x, t);
      if (s) {
        w += handle.x * s.delta;
        guides.x.push(s.line);
      }
    }
    if (handle.y) {
      const edge = handle.y > 0 ? start.y + h : start.y + start.h - h;
      const s = nearest([edge], opts.lines.y, t);
      if (s) {
        h += handle.y * s.delta;
        guides.y.push(s.line);
      }
    }
  }

  if (opts.keepRatio && start.w > 0 && start.h > 0) {
    const ratio = start.w / start.h;
    if (handle.x && handle.y) {
      // Corner: the dimension that changed the most wins.
      if (Math.abs(w / start.w) >= Math.abs(h / start.h)) h = w / ratio;
      else w = h * ratio;
    } else if (handle.x) h = w / ratio;
    else w = h * ratio;
  }
  w = Math.max(MIN_SIZE, w);
  h = Math.max(MIN_SIZE, h);

  const c0 = center(start);
  let c = c0;
  if (!opts.fromCenter) {
    // The point opposite the handle stays fixed in the world.
    const anchorOld = rotatePoint(
      { x: (-handle.x * start.w) / 2, y: (-handle.y * start.h) / 2 },
      rotation,
    );
    const anchorNew = rotatePoint({ x: (-handle.x * w) / 2, y: (-handle.y * h) / 2 }, rotation);
    c = { x: c0.x + anchorOld.x - anchorNew.x, y: c0.y + anchorOld.y - anchorNew.y };
  }
  return { rect: { x: c.x - w / 2, y: c.y - h / 2, w, h }, guides };
}

/** Angle (degrees) for the rotation handle pointing towards `pointer`. */
export function rotationFor(c: Point, pointer: Point, step: number | null): number {
  let deg = (Math.atan2(pointer.y - c.y, pointer.x - c.x) * 180) / Math.PI + 90;
  if (step) deg = Math.round(deg / step) * step;
  else {
    // Light snapping to right angles.
    const right = Math.round(deg / 90) * 90;
    if (Math.abs(deg - right) < 4) deg = right;
  }
  deg = ((deg % 360) + 360) % 360;
  return deg > 180 ? deg - 360 : deg;
}

// ── Align and distribute ────────────────────────────────────────────────────

export type AlignMode = 'left' | 'hcenter' | 'right' | 'top' | 'vcenter' | 'bottom';

/** New positions aligning the boxes to `ref` (canvas or selection). */
export function align(rects: Rect[], mode: AlignMode, ref: Rect): Point[] {
  return rects.map((r) => {
    switch (mode) {
      case 'left':
        return { x: ref.x, y: r.y };
      case 'hcenter':
        return { x: ref.x + (ref.w - r.w) / 2, y: r.y };
      case 'right':
        return { x: ref.x + ref.w - r.w, y: r.y };
      case 'top':
        return { x: r.x, y: ref.y };
      case 'vcenter':
        return { x: r.x, y: ref.y + (ref.h - r.h) / 2 };
      case 'bottom':
        return { x: r.x, y: ref.y + ref.h - r.h };
    }
  });
}

/** Equal gaps between the boxes (at least 3), keeping the first and the last. */
export function distribute(rects: Rect[], axis: 'x' | 'y'): Point[] {
  const out = rects.map((r) => ({ x: r.x, y: r.y }));
  if (rects.length < 3) return out;
  const size = axis === 'x' ? 'w' : 'h';
  const order = rects.map((r, i) => ({ r, i })).sort((a, b) => a.r[axis] - b.r[axis]);
  const first = order[0]!.r;
  const last = order[order.length - 1]!.r;
  const total = last[axis] + last[size] - first[axis];
  const used = order.reduce((s, o) => s + o.r[size], 0);
  const gap = (total - used) / (order.length - 1);
  let pos = first[axis];
  for (const { r, i } of order) {
    out[i]![axis] = pos;
    pos += r[size] + gap;
  }
  return out;
}

// ── Grid tool ───────────────────────────────────────────────────────────────

export interface GridSpec {
  cols: number;
  rows: number;
  /** Gap between cells and outer margin, in canvas px. */
  gap: number;
  margin: number;
}

/** Cells of a regular grid inside `area`. */
export function gridCells(area: Rect, g: GridSpec): Rect[] {
  const innerW = area.w - 2 * g.margin - (g.cols - 1) * g.gap;
  const innerH = area.h - 2 * g.margin - (g.rows - 1) * g.gap;
  const cw = Math.max(MIN_SIZE, innerW / g.cols);
  const ch = Math.max(MIN_SIZE, innerH / g.rows);
  const out: Rect[] = [];
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      out.push({
        x: area.x + g.margin + c * (cw + g.gap),
        y: area.y + g.margin + r * (ch + g.gap),
        w: cw,
        h: ch,
      });
    }
  }
  return out;
}

/** Preset: cells as fractions of the area (before subtracting margins and gaps). */
export const GRID_PRESETS: { id: string; label: string; cells: Rect[] }[] = [
  {
    id: 'cols2',
    label: t('composition.presets.cols2'),
    cells: [
      { x: 0, y: 0, w: 0.5, h: 1 },
      { x: 0.5, y: 0, w: 0.5, h: 1 },
    ],
  },
  {
    id: 'cols3',
    label: t('composition.presets.cols3'),
    cells: [0, 1, 2].map((i) => ({ x: i / 3, y: 0, w: 1 / 3, h: 1 })),
  },
  {
    id: 'grid2x2',
    label: '2 × 2',
    cells: [0, 1, 2, 3].map((i) => ({ x: (i % 2) / 2, y: Math.floor(i / 2) / 2, w: 0.5, h: 0.5 })),
  },
  {
    id: 'sidebar',
    label: t('composition.presets.sidebar'),
    cells: [
      { x: 0, y: 0, w: 0.7, h: 1 },
      { x: 0.7, y: 0, w: 0.3, h: 1 },
    ],
  },
  {
    id: 'ticker',
    label: t('composition.presets.ticker'),
    cells: [
      { x: 0, y: 0, w: 1, h: 0.85 },
      { x: 0, y: 0.85, w: 1, h: 0.15 },
    ],
  },
];

/** Cells of a preset inside `area`, with outer margin and gap between cells. */
export function presetCells(area: Rect, cells: Rect[], gap: number, margin: number): Rect[] {
  const inner = {
    x: area.x + margin,
    y: area.y + margin,
    w: area.w - 2 * margin,
    h: area.h - 2 * margin,
  };
  const half = gap / 2;
  const eps = 1e-6;
  return cells.map((c) => {
    // Half a gap on inner sides, none on sides touching the edge.
    const left = c.x > eps ? half : 0;
    const top = c.y > eps ? half : 0;
    const right = c.x + c.w < 1 - eps ? half : 0;
    const bottom = c.y + c.h < 1 - eps ? half : 0;
    return {
      x: inner.x + c.x * inner.w + left,
      y: inner.y + c.y * inner.h + top,
      w: Math.max(MIN_SIZE, c.w * inner.w - left - right),
      h: Math.max(MIN_SIZE, c.h * inner.h - top - bottom),
    };
  });
}
