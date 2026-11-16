import {
  SLIDE_TYPE_LABELS,
  WIDGET_LABELS,
  type SlideDto,
  type SlideType,
  type CompositionConfig,
  type WidgetConfig,
} from '@lookatme/shared';
import { LayoutDashboard } from 'lucide-react';
import { WIDGETS } from '../../../render/widgets/registry.js';
import { SLIDE_TYPE_ICONS } from './slideMeta.js';

import { cn } from '../../../lib/cn.js';

/** Miniatura 16:9 di una slide (thumbnail del media o icona del tipo). */
export function SlideThumb({
  slide,
  className,
}: {
  slide: Pick<SlideDto, 'type' | 'thumbUrl' | 'config'>;
  className?: string;
}) {
  if (slide.type === 'widget')
    return <WidgetThumb config={slide.config as WidgetConfig} className={className} />;
  if (slide.type === 'composition') return <CompositionThumb slide={slide} className={className} />;
  const Icon = SLIDE_TYPE_ICONS[slide.type];
  const bg = 'background' in slide.config ? slide.config.background : '#f8f9fc';
  const fit = 'fit' in slide.config ? slide.config.fit : 'cover';
  return (
    <div
      className={cn(
        'relative flex aspect-video items-center justify-center overflow-hidden',
        className,
      )}
      style={{ background: slide.thumbUrl ? bg : '#eaecf4' }}
    >
      {slide.thumbUrl ? (
        <img
          src={slide.thumbUrl}
          alt=""
          loading="lazy"
          className="h-full w-full"
          style={{ objectFit: fit === 'fill' ? 'fill' : fit === 'none' ? 'none' : fit }}
        />
      ) : (
        <Icon className="size-10 text-gray-400" aria-hidden />
      )}
      {slide.type !== 'image' && slide.thumbUrl && (
        <span className="absolute right-1.5 bottom-1.5 rounded bg-black/60 p-1 text-white">
          <Icon className="size-3.5" aria-hidden />
        </span>
      )}
    </div>
  );
}

const LAYER_TONES: Record<string, string> = {
  image: '#36b9cc',
  video: '#1cc88a',
  widget: '#f6c23e',
  frame: '#858796',
  text: '#ffffff',
  shape: '#4e73df',
  slide: '#e74a3b',
};

/** Miniatura schematica di una composizione: tela (con lo sfondo) e riquadri dei livelli. */
function CompositionThumb({
  slide,
  className,
}: {
  slide: Pick<SlideDto, 'config' | 'thumbUrl'>;
  className?: string;
}) {
  const c = slide.config as CompositionConfig;
  const bg = c.canvas.background;
  return (
    <div
      className={cn(
        'relative flex aspect-video items-center justify-center overflow-hidden bg-gray-800',
        className,
      )}
    >
      <div
        className="relative h-full max-w-full"
        style={{
          aspectRatio: `${c.canvas.width} / ${c.canvas.height}`,
          background: bg.color === 'transparent' ? '#000' : bg.color,
        }}
      >
        {slide.thumbUrl && (
          <img
            src={slide.thumbUrl}
            alt=""
            loading="lazy"
            className="absolute inset-0 h-full w-full"
            style={{ objectFit: bg.fit === 'none' ? 'none' : bg.fit }}
          />
        )}
        {[...c.layers]
          .sort((a, b) => a.zIndex - b.zIndex)
          .filter((l) => !l.hidden)
          .map((l) => (
            <div
              key={l.id}
              className="absolute rounded-[2px] border"
              style={{
                left: `${l.x}%`,
                top: `${l.y}%`,
                width: `${l.w}%`,
                height: `${l.h}%`,
                transform: l.rotation ? `rotate(${l.rotation}deg)` : undefined,
                borderColor: LAYER_TONES[l.content.type],
                background: `${LAYER_TONES[l.content.type]}33`,
              }}
            />
          ))}
      </div>
      <span className="absolute right-1.5 bottom-1.5 rounded bg-black/60 p-1 text-white">
        <LayoutDashboard className="size-3.5" aria-hidden />
      </span>
    </div>
  );
}

/** Miniatura di un widget: icona e nome sui colori del widget. */
function WidgetThumb({ config, className }: { config: WidgetConfig; className?: string }) {
  const Icon = WIDGETS[config.widget]?.icon ?? SLIDE_TYPE_ICONS.widget;
  const { background, color } = config.props as { background: string; color: string };
  return (
    <div
      className={cn(
        'flex aspect-video flex-col items-center justify-center gap-1 overflow-hidden',
        className,
      )}
      style={{
        background:
          background === 'transparent' ? 'linear-gradient(135deg,#4e73df,#224abe)' : background,
        color: background === 'transparent' ? '#fff' : color,
      }}
    >
      <Icon className="size-8 opacity-90" aria-hidden />
      <span className="text-xs font-semibold opacity-90">{WIDGET_LABELS[config.widget]?.name}</span>
    </div>
  );
}

export function SlideTypeLabel({ type }: { type: SlideType }) {
  const Icon = SLIDE_TYPE_ICONS[type];
  return (
    <span className="inline-flex items-center gap-1 whitespace-nowrap">
      <Icon className="size-3.5 text-gray-400" aria-hidden />
      {SLIDE_TYPE_LABELS[type]}
    </span>
  );
}
