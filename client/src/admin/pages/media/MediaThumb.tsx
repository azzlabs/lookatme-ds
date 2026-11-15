import type { MediaDto } from '@lookatme/shared';
import { Film, Image as ImageIcon } from 'lucide-react';
import { cn } from '../../../lib/cn.js';

/** Anteprima quadrata di un media (thumbnail o icona del tipo). */
export function MediaThumb({
  media,
  className,
}: {
  media: Pick<MediaDto, 'kind' | 'thumbUrl' | 'originalName'>;
  className?: string;
}) {
  const Icon = media.kind === 'video' ? Film : ImageIcon;
  return (
    <div
      className={cn(
        'relative flex items-center justify-center overflow-hidden bg-[repeating-conic-gradient(#f1f2f6_0%_25%,#fff_0%_50%)] bg-[length:16px_16px]',
        className,
      )}
    >
      {media.thumbUrl ? (
        <img src={media.thumbUrl} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : (
        <Icon className="size-8 text-gray-400" aria-hidden />
      )}
      {media.kind === 'video' && media.thumbUrl && (
        <span className="absolute right-1 bottom-1 rounded bg-black/60 p-0.5 text-white">
          <Film className="size-3" aria-hidden />
        </span>
      )}
    </div>
  );
}
