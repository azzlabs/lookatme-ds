import type { SlideType } from '@lookatme/shared';
import {
  Film,
  Globe,
  Image as ImageIcon,
  LayoutDashboard,
  Puzzle,
  type LucideIcon,
} from 'lucide-react';

export const SLIDE_TYPE_ICONS: Record<SlideType, LucideIcon> = {
  image: ImageIcon,
  video: Film,
  frame: Globe,
  widget: Puzzle,
  composition: LayoutDashboard,
};

export const SLIDE_TYPE_HINTS: Record<SlideType, string> = {
  image: 'Una foto, una locandina, una grafica.',
  video: 'Un filmato MP4 o WebM, anche con audio.',
  frame: 'Una pagina web mostrata a tutto schermo.',
  widget: 'Orologio, meteo, notizie, articoli WordPress e altro.',
  composition: 'Più contenuti liberi su una tela: sfondo, testi, widget, pagine web.',
};

/** Secondi ↔ millisecondi per i campi durata. */
export const msToSec = (ms: number) => Math.round(ms / 100) / 10;
export const secToMs = (sec: number) => Math.round(sec * 1000);

/** Posizioni di immagini e video nel riquadro (object-position). */
export const POSITIONS = [
  ['center', 'Centro'],
  ['top', 'Alto'],
  ['bottom', 'Basso'],
  ['left', 'Sinistra'],
  ['right', 'Destra'],
  ['top left', 'Alto a sinistra'],
  ['top right', 'Alto a destra'],
  ['bottom left', 'Basso a sinistra'],
  ['bottom right', 'Basso a destra'],
] as const;
