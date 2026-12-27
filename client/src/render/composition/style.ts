import type { CompositionConfig, Layer, LayerContent } from '@lookatme/shared';
import { FONTS } from '../widgets/layout.js';
import type { CSSProperties } from 'react';

/** A layer's rectangle in px of the reference canvas. */
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Saved percentages → canvas px. */
export const layerRect = (
  l: Pick<Layer, 'x' | 'y' | 'w' | 'h'>,
  canvas: CompositionConfig['canvas'],
): Rect => ({
  x: (l.x / 100) * canvas.width,
  y: (l.y / 100) * canvas.height,
  w: (l.w / 100) * canvas.width,
  h: (l.h / 100) * canvas.height,
});

/** Style of a layer's box (position, rotation, appearance). */
export function layerFrameStyle(
  rect: Rect,
  l: Pick<Layer, 'rotation' | 'opacity' | 'radius' | 'shadow'>,
  zIndex: number,
): CSSProperties {
  return {
    position: 'absolute',
    left: rect.x,
    top: rect.y,
    width: rect.w,
    height: rect.h,
    transform: l.rotation ? `rotate(${l.rotation}deg)` : undefined,
    opacity: l.opacity,
    borderRadius: l.radius || undefined,
    overflow: 'hidden',
    boxShadow: l.shadow ? '0 12px 32px rgba(0,0,0,0.35), 0 4px 10px rgba(0,0,0,0.25)' : undefined,
    zIndex,
  };
}

/** Visible layers from bottom to top (zIndex, then list order). */
export function layersInPaintOrder<T extends Pick<Layer, 'zIndex' | 'hidden'>>(layers: T[]): T[] {
  return layers
    .map((l, i) => ({ l, i }))
    .sort((a, b) => a.l.zIndex - b.l.zIndex || a.i - b.i)
    .map((x) => x.l);
}

/** Style of a text layer's box (also used by the inline editor). */
export function textBoxStyle(c: Extract<LayerContent, { type: 'text' }>): CSSProperties {
  return {
    position: 'absolute',
    inset: 0,
    display: 'flex',
    flexDirection: 'column',
    justifyContent:
      c.verticalAlign === 'middle'
        ? 'center'
        : c.verticalAlign === 'bottom'
          ? 'flex-end'
          : 'flex-start',
    padding: c.padding,
    background: c.background,
    color: c.color,
    fontFamily: FONTS[c.fontFamily],
    fontSize: c.fontSize,
    lineHeight: c.lineHeight,
    textAlign: c.align,
    overflow: 'hidden',
    overflowWrap: 'break-word',
  };
}
