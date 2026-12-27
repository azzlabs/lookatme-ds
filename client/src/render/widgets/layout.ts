import type { WidgetProps, WordPressData, WordPressPost } from '@lookatme/shared';
import { locale } from '../../lib/i18n.js';

/** Font families available for widgets and text layers. */
export const FONTS: Record<'Nunito' | 'system-ui' | 'Georgia' | 'monospace', string> = {
  Nunito: 'Nunito, system-ui, sans-serif',
  'system-ui': 'system-ui, -apple-system, "Segoe UI", sans-serif',
  Georgia: 'Georgia, "Times New Roman", serif',
  monospace: 'ui-monospace, "SF Mono", Menlo, monospace',
};

/** Text size that fits the box: the minimum between the height and width limits. */
export function fitFont(
  w: number,
  h: number,
  heightRatio: number,
  chars: number,
  scale = 1,
): number {
  if (!w || !h) return 0;
  const byHeight = h * heightRatio;
  const byWidth = w / Math.max(chars * 0.56, 1);
  return Math.max(8, Math.min(byHeight, byWidth) * scale);
}

export const formatWidgetDate = (
  ms: number,
  tz: string,
  kind: 'long' | 'medium' | 'short' | 'weekday',
) => {
  const opts: Intl.DateTimeFormatOptions =
    kind === 'long'
      ? { weekday: 'long', day: 'numeric', month: 'long' }
      : kind === 'medium'
        ? { day: 'numeric', month: 'short', year: 'numeric' }
        : kind === 'short'
          ? { day: '2-digit', month: '2-digit', year: 'numeric' }
          : { weekday: 'long' };
  const s = new Intl.DateTimeFormat(locale(), { timeZone: tz, ...opts }).format(ms);
  return s.charAt(0).toUpperCase() + s.slice(1);
};

/** Posts to show in "image" mode (without an image: skipped or shown as a post). */
export function wordpressPosts(
  props: WidgetProps<'wordpress'>,
  data: WordPressData,
): WordPressPost[] {
  const posts = data.posts.slice(0, props.count);
  return props.mode === 'image' && props.fallback === 'skip' ? posts.filter((p) => p.image) : posts;
}
