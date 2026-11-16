import type { WidgetConfig, WidgetId, WidgetProps, WordPressData } from '@lookatme/shared';
import {
  CalendarDays,
  Clock,
  CloudSun,
  Newspaper,
  QrCode,
  Rss,
  Ticket,
  Timer,
  Type,
  type LucideIcon,
} from 'lucide-react';
import type { ComponentType } from 'react';
import {
  ClockWidget,
  CountdownWidget,
  DateWidget,
  QrCodeWidget,
  TextWidget,
  type WidgetComponentProps,
} from './basic.js';
import { FeedWidget, WordPressWidget } from './feeds.js';
import { wordpressPosts } from './layout.js';
import { CounterWidget } from './counter.js';
import { WeatherWidget } from './weather.js';

export interface WidgetDefinition<W extends WidgetId> {
  icon: LucideIcon;
  Component: ComponentType<WidgetComponentProps<WidgetProps<W>>>;
  /**
   * Nello slideshow il widget diventa più slide (es. un articolo per slide):
   * restituisce le props di ciascuna, oppure null se non si espande.
   */
  expand?: (props: WidgetProps<W>, data: unknown) => WidgetProps<W>[] | null;
}

type Registry = { [W in WidgetId]: WidgetDefinition<W> };

/** Registro dei widget (vedi specs/10-widget.md#registro-dei-widget). */
export const WIDGETS: Registry = {
  clock: { icon: Clock, Component: ClockWidget },
  date: { icon: CalendarDays, Component: DateWidget },
  text: { icon: Type, Component: TextWidget },
  countdown: { icon: Timer, Component: CountdownWidget },
  qrcode: { icon: QrCode, Component: QrCodeWidget },
  weather: { icon: CloudSun, Component: WeatherWidget },
  feed: { icon: Rss, Component: FeedWidget },
  counter: { icon: Ticket, Component: CounterWidget },
  wordpress: {
    icon: Newspaper,
    Component: WordPressWidget,
    expand: (props, data) => {
      if (props.mode === 'list' || !data) return null;
      const posts = wordpressPosts(props, data as WordPressData);
      return posts.length ? posts.map((_, i) => ({ ...props, postIndex: i })) : null;
    },
  },
};

/** Espansione di un widget configurato (tipizzata sul widget specifico). */
export function expandWidget(config: WidgetConfig, data: unknown): WidgetConfig[] | null {
  const def = WIDGETS[config.widget] as WidgetDefinition<WidgetId>;
  const out = def.expand?.(config.props as never, data);
  return out ? out.map((props) => ({ widget: config.widget, props }) as WidgetConfig) : null;
}
