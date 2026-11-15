import type { SlideType } from '@lookatme/shared';
import { Film, Globe, Image as ImageIcon, Puzzle, type LucideIcon } from 'lucide-react';

export const SLIDE_TYPE_ICONS: Record<SlideType, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  frame: Globe,
  widget: Puzzle,
};

export const SLIDE_TYPE_HINTS: Record<SlideType, string> = {
  image: 'Una foto, una locandina, una grafica.',
  video: 'Un filmato MP4 o WebM, anche con audio.',
  frame: 'Una pagina web mostrata a tutto schermo.',
  widget: 'Orologio, meteo, notizie, articoli WordPress e altro.',
};

/** Secondi ↔ millisecondi per i campi durata. */
export const msToSec = (ms: number) => Math.round(ms / 100) / 10;
export const secToMs = (sec: number) => Math.round(sec * 1000);
