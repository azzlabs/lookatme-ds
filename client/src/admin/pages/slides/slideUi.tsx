import {
  SLIDE_TYPE_LABELS,
  WIDGET_LABELS,
  type SlideDto,
  type SlideType,
  type WidgetConfig,
} from '@lookatme/shared';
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
