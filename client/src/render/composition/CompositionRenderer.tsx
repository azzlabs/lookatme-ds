import {
  COMPOSITION_MAX_DEPTH,
  layerAsSlideConfig,
  sanitizeHtml,
  type CompositionConfig,
  type LayerContent,
  type RenderMediaDto,
  type RenderSlideDto,
} from '@lookatme/shared';
import { useEffect, useMemo, type CSSProperties } from 'react';
import { SlideRenderer } from '../SlideRenderer.js';
import { useBoxSize } from '../widgets/state.js';
import { layerFrameStyle, layerRect, layersInPaintOrder, textBoxStyle } from './style.js';
import './text.css';
import { t } from '../../lib/i18n.js';

export interface LayerRenderContext {
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
  active: boolean;
  preview?: boolean;
  /** Inclusion level (0 = main slide). */
  depth: number;
}

const fill: CSSProperties = { position: 'absolute', inset: 0 };

/**
 * Composition in the available box, scaled keeping the canvas's aspect ratio
 * (see specs/08-slides.md#composition).
 */
export function CompositionSlide({
  config,
  onReady,
  ...ctx
}: LayerRenderContext & { config: CompositionConfig; onReady?: () => void }) {
  const [ref, { w, h }] = useBoxSize<HTMLDivElement>();
  const { width, height } = config.canvas;
  const scale = w && h ? Math.min(w / width, h / height) : 0;

  // Ready on mount: the layers' contents load by themselves.
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div ref={ref} style={{ ...fill, overflow: 'hidden' }}>
      {scale > 0 && (
        <div
          style={{
            position: 'absolute',
            left: (w - width * scale) / 2,
            top: (h - height * scale) / 2,
            width,
            height,
            transform: `scale(${scale})`,
            transformOrigin: '0 0',
          }}
        >
          <CompositionCanvas config={config} {...ctx} />
        </div>
      )}
    </div>
  );
}

/** Canvas at the reference resolution (px), unscaled: background and layers. */
export function CompositionCanvas({
  config,
  ...ctx
}: LayerRenderContext & { config: CompositionConfig }) {
  const layers = useMemo(() => layersInPaintOrder(config.layers), [config.layers]);
  return (
    <div style={{ ...fill, overflow: 'hidden' }}>
      <CanvasBackground canvas={config.canvas} media={ctx.media} />
      {layers.map((l, i) =>
        l.hidden ? null : (
          <div key={l.id} style={layerFrameStyle(layerRect(l, config.canvas), l, i + 1)}>
            <LayerContentView content={l.content} {...ctx} />
          </div>
        ),
      )}
    </div>
  );
}

export function CanvasBackground({
  canvas,
  media,
}: {
  canvas: CompositionConfig['canvas'];
  media: Record<number, RenderMediaDto>;
}) {
  const bg = canvas.background;
  const m = bg.mediaId ? media[bg.mediaId] : undefined;
  return (
    <div style={{ ...fill, background: bg.color }}>
      {m && (
        <img
          src={m.url}
          alt=""
          draggable={false}
          style={{ ...fill, width: '100%', height: '100%', objectFit: bg.fit }}
        />
      )}
    </div>
  );
}

/** A layer's content, over the whole area of its box. */
export function LayerContentView({
  content,
  slides,
  media,
  active,
  preview,
  depth,
}: LayerRenderContext & { content: LayerContent }) {
  switch (content.type) {
    case 'image':
    case 'video':
    case 'frame':
    case 'widget': {
      const config = layerAsSlideConfig(content) as Record<string, unknown>;
      // In layers the video doesn't decide the duration: it loops if requested.
      if (content.type === 'video') config.playUntilEnd = false;
      return (
        <SlideRenderer
          slide={{ id: 0, type: content.type, config: config as never }}
          slides={slides}
          media={media}
          active={active}
          preview={preview}
          depth={depth + 1}
        />
      );
    }
    case 'text':
      return <TextLayer content={content} />;
    case 'shape':
      return <ShapeLayer content={content} />;
    case 'slide': {
      const slide = slides[content.slideId];
      if (!slide || depth >= COMPOSITION_MAX_DEPTH) {
        return preview ? <Placeholder text={t('widgetRender.slideUnavailable')} /> : null;
      }
      return (
        <SlideRenderer
          slide={slide}
          slides={slides}
          media={media}
          active={active}
          preview={preview}
          depth={depth + 1}
        />
      );
    }
  }
}

type TextContent = Extract<LayerContent, { type: 'text' }>;

function TextLayer({ content }: { content: TextContent }) {
  const html = useMemo(() => sanitizeHtml(content.html), [content.html]);
  return (
    <div className="lam-text" style={textBoxStyle(content)}>
      <div dangerouslySetInnerHTML={{ __html: html }} />
    </div>
  );
}

function ShapeLayer({ content }: { content: Extract<LayerContent, { type: 'shape' }> }) {
  return (
    <div
      style={{
        ...fill,
        boxSizing: 'border-box',
        background: content.fill,
        border: content.strokeWidth
          ? `${content.strokeWidth}px ${content.dashed ? 'dashed' : 'solid'} ${content.stroke}`
          : undefined,
        borderRadius: content.shape === 'ellipse' ? '50%' : 'inherit',
      }}
    />
  );
}

function Placeholder({ text }: { text: string }) {
  return (
    <div
      style={{
        ...fill,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: 'repeating-linear-gradient(45deg,#e3e6f0 0 12px,#f8f9fc 12px 24px)',
        color: '#858796',
        fontSize: 32,
        fontFamily: 'Nunito, sans-serif',
      }}
    >
      {text}
    </div>
  );
}
