import type { LayerType } from '@lookatme/shared';
import {
  Film,
  Globe,
  Image as ImageIcon,
  Layers,
  Puzzle,
  Square,
  Type,
  type LucideIcon,
} from 'lucide-react';

export const LAYER_ICONS: Record<LayerType, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  widget: Puzzle,
  frame: Globe,
  text: Type,
  shape: Square,
  slide: Layers,
};
