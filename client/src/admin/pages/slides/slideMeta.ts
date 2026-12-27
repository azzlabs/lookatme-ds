import type { SlideType } from '@lookatme/shared';
import {
  Film,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Puzzle,
  type LucideIcon,
} from 'lucide-react';
import { t } from '../../../lib/i18n.js';

export const SLIDE_TYPE_ICONS: Record<SlideType, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  frame: Globe,
  widget: Puzzle,
  composition: LayoutDashboard,
};

export const SLIDE_TYPE_HINTS: Record<SlideType, string> = {
  image: t('slideTypeHints.image'),
  video: t('slideTypeHints.video'),
  frame: t('slideTypeHints.frame'),
  widget: t('slideTypeHints.widget'),
  composition: t('slideTypeHints.composition'),
};

/** Seconds ↔ milliseconds for duration fields. */
export const msToSec = (ms: number) => Math.round(ms / 100) / 10;
export const secToMs = (sec: number) => Math.round(sec * 1000);

/** Positions of images and videos in the box (object-position). */
export const POSITIONS = [
  ['center', t('positions.center')],
  ['top', t('positions.top')],
  ['bottom', t('positions.bottom')],
  ['left', t('positions.left')],
  ['right', t('positions.right')],
  ['top left', t('positions.topLeft')],
  ['top right', t('positions.topRight')],
  ['bottom left', t('positions.bottomLeft')],
  ['bottom right', t('positions.bottomRight')],
] as const;
