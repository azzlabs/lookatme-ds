import type {
  CompositionConfig,
  FrameConfig,
  ImageConfig,
  RenderMediaDto,
  RenderSlideDto,
  VideoConfig,
  WidgetConfig,
} from '@lookatme/shared';
import { useEffect, useRef, useState, type ComponentType, type CSSProperties } from 'react';
import type { WidgetComponentProps } from './widgets/basic.js';
import { WIDGETS } from './widgets/registry.js';
import { CompositionSlide } from './composition/CompositionRenderer.js';
import { t } from '../lib/i18n.js';

/**
 * Draws a slide over the whole area (see specs/08-slides.md#renderer).
 * Shared by player, previews and editor: what you see in the dashboard is what goes on air.
 */
export interface SlideRendererProps {
  slide: RenderSlideDto;
  media: Record<number, RenderMediaDto>;
  /** Slides included by compositions (nested ones too). */
  slides?: Record<number, RenderSlideDto>;
  /** Inclusion level inside a composition (0 = main slide). */
  depth?: number;
  /** Only when active do videos start and frames refresh. */
  active: boolean;
  /** Dashboard preview: frames receive no clicks or scrolling. */
  preview?: boolean;
  onReady?: () => void;
  onEnded?: () => void;
  onError?: (err: Error) => void;
}

const fill: CSSProperties = { position: 'absolute', inset: 0, width: '100%', height: '100%' };

export function SlideRenderer(props: SlideRendererProps) {
  const { slide } = props;
  switch (slide.type) {
    case 'image':
      return <ImageSlide {...props} config={slide.config as ImageConfig} />;
    case 'video':
      return <VideoSlide {...props} config={slide.config as VideoConfig} />;
    case 'frame':
      return <FrameSlide {...props} config={slide.config as FrameConfig} />;
    case 'widget':
      return <WidgetSlide {...props} config={slide.config as WidgetConfig} />;
    case 'composition':
      return (
        <CompositionSlide
          config={slide.config as CompositionConfig}
          slides={props.slides ?? {}}
          media={props.media}
          active={props.active}
          preview={props.preview}
          depth={props.depth ?? 0}
          onReady={props.onReady}
        />
      );
  }
}

function MissingMedia() {
  return (
    <div
      style={{
        ...fill,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: '#858796',
        fontSize: 48,
        fontFamily: 'Nunito, sans-serif',
      }}
    >
      {t('widgetRender.mediaUnavailable')}
    </div>
  );
}

function ImageSlide({
  config,
  media,
  onReady,
  onError,
}: SlideRendererProps & { config: ImageConfig }) {
  const m = media[config.mediaId];
  if (!m) return <MissingMedia />;
  return (
    <div style={{ ...fill, background: config.background }}>
      <img
        src={m.url}
        alt=""
        draggable={false}
        onLoad={() => onReady?.()}
        onError={() => onError?.(new Error(`Image not loaded: ${m.url}`))}
        style={{ ...fill, objectFit: config.fit, objectPosition: config.position }}
      />
    </div>
  );
}

function VideoSlide({
  config,
  media,
  active,
  onReady,
  onEnded,
  onError,
}: SlideRendererProps & { config: VideoConfig }) {
  const ref = useRef<HTMLVideoElement>(null);
  const m = media[config.mediaId];

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    if (active) {
      v.currentTime = 0;
      // Browsers block autoplay with audio: in that case retry muted.
      v.play().catch(() => {
        v.muted = true;
        void v.play().catch(() => undefined);
      });
    } else {
      v.pause();
    }
  }, [active]);

  if (!m) return <MissingMedia />;
  return (
    <div style={{ ...fill, background: config.background }}>
      <video
        ref={ref}
        src={m.url}
        muted={config.muted}
        loop={config.loop && !config.playUntilEnd}
        playsInline
        preload="auto"
        onLoadedData={() => onReady?.()}
        onEnded={() => onEnded?.()}
        onError={() => onError?.(new Error(`Video not loaded: ${m.url}`))}
        style={{ ...fill, objectFit: config.fit, objectPosition: config.position }}
      />
    </div>
  );
}

function FrameSlide({
  config,
  active,
  preview,
  onReady,
}: SlideRendererProps & { config: FrameConfig }) {
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!active || !config.refreshIntervalSec) return;
    const t = setInterval(() => setReloadKey((k) => k + 1), config.refreshIntervalSec * 1000);
    return () => clearInterval(t);
  }, [active, config.refreshIntervalSec]);

  const zoom = config.zoom || 1;
  const sandbox = config.allowScripts
    ? 'allow-scripts allow-same-origin allow-forms'
    : 'allow-same-origin';

  return (
    <div
      style={{
        ...fill,
        overflow: 'hidden',
        background: config.transparent ? 'transparent' : '#ffffff',
      }}
    >
      <iframe
        key={reloadKey}
        src={config.url}
        title={t('slideTypes.frame')}
        sandbox={sandbox}
        referrerPolicy="no-referrer"
        onLoad={() => onReady?.()}
        style={{
          position: 'absolute',
          top: 0,
          left: 0,
          border: 0,
          width: `${100 / zoom}%`,
          height: `${100 / zoom}%`,
          transform: `scale(${zoom})`,
          transformOrigin: '0 0',
          background: config.transparent ? 'transparent' : '#ffffff',
          colorScheme: config.transparent ? 'normal' : undefined,
          pointerEvents: preview ? 'none' : undefined,
        }}
      />
    </div>
  );
}

function WidgetSlide({ config, active, onReady }: SlideRendererProps & { config: WidgetConfig }) {
  // Widgets draw immediately (data may arrive later): ready on mount.
  useEffect(() => {
    onReady?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const def = WIDGETS[config.widget];
  if (!def) return null;
  const Component = def.Component as ComponentType<WidgetComponentProps<unknown>>;
  return <Component props={config.props} active={active} />;
}
