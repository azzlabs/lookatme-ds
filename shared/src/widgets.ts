import { z } from 'zod';
import type { TranslationKey } from './i18n/index.js';

/**
 * Widgets (see specs/10-widgets.md). The property schemas are shared: the server uses them
 * to validate, the dashboard to generate the form (via JSON Schema and the `meta` metadata).
 *
 * Metadata used by the form (texts are translation keys):
 * - `title`, `description`: label and hint;
 * - `options`: labels for an enum's values (a translation key or a literal example);
 * - `ui`: special control (`color`, `colorOrTransparent`, `textarea`, `timezone`, `datetime`,
 *   `location`, `wpCategories`, `url`);
 * - `group`: form section (`style` for the common properties);
 * - `showIf`: shows the field only if another field has one of the given values.
 *
 * Widget names and descriptions: translation keys `widgets.<id>.name` / `.description`.
 */

type FieldMeta = {
  title?: TranslationKey;
  description?: TranslationKey;
  options?: Record<string, TranslationKey | string>;
  ui?: string;
  group?: 'style';
  showIf?: Record<string, readonly unknown[]>;
};
const meta = (m: FieldMeta) => m;

const color = (title: TranslationKey, def: string) =>
  z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'validation.invalidColor')
    .default(def)
    .meta(meta({ title, ui: 'color' }));

/** Style properties common to all widgets. */
const styleShape = {
  fontFamily: z
    .enum(['Nunito', 'system-ui', 'Georgia', 'monospace'])
    .default('Nunito')
    .meta(
      meta({
        title: 'widgetFields.font',
        group: 'style',
        options: {
          Nunito: 'Nunito',
          'system-ui': 'widgetFields.fontSystem',
          Georgia: 'widgetFields.fontSerif',
          monospace: 'widgetFields.fontMonospace',
        },
      }),
    ),
  color: color('widgetFields.textColor', '#ffffff').meta(
    meta({ title: 'widgetFields.textColor', ui: 'color', group: 'style' }),
  ),
  background: z
    .string()
    .regex(/^(#[0-9a-fA-F]{6}|transparent)$/, 'validation.invalidColor')
    .default('transparent')
    .meta(meta({ title: 'widgetFields.background', ui: 'colorOrTransparent', group: 'style' })),
  align: z
    .enum(['left', 'center', 'right'])
    .default('center')
    .meta(
      meta({
        title: 'widgetFields.align',
        group: 'style',
        options: {
          left: 'widgetFields.alignLeft',
          center: 'widgetFields.alignCenter',
          right: 'widgetFields.alignRight',
        },
      }),
    ),
  scale: z
    .number()
    .min(0.25)
    .max(4)
    .default(1)
    .meta(
      meta({
        title: 'widgetFields.textSize',
        description: 'widgetFields.textSizeHint',
        group: 'style',
        ui: 'scale',
      }),
    ),
};

const timezoneField = z
  .string()
  .nullable()
  .default(null)
  .meta(
    meta({
      title: 'widgetFields.timezone',
      description: 'widgetFields.timezoneHint',
      ui: 'timezone',
    }),
  );

const dateFormatOptions = {
  long: 'widgetFields.dateLongExample',
  medium: 'widgetFields.dateMediumExample',
  short: 'widgetFields.dateShortExample',
} as const;

export const clockPropsSchema = z.object({
  style: z
    .enum(['digital', 'analog'])
    .default('digital')
    .meta(
      meta({
        title: 'widgetFields.clockStyle',
        options: { digital: 'widgetFields.clockDigital', analog: 'widgetFields.clockAnalog' },
      }),
    ),
  format: z
    .enum(['HH:mm', 'HH:mm:ss', 'h:mm a'])
    .default('HH:mm')
    .meta(
      meta({
        title: 'widgetFields.format',
        options: { 'HH:mm': '14:30', 'HH:mm:ss': '14:30:15', 'h:mm a': '2:30 PM' },
        showIf: { style: ['digital'] },
      }),
    ),
  showDate: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showDate' })),
  dateFormat: z
    .enum(['long', 'medium', 'short'])
    .default('long')
    .meta(
      meta({
        title: 'widgetFields.dateFormat',
        options: dateFormatOptions,
        showIf: { showDate: [true] },
      }),
    ),
  timezone: timezoneField,
  ...styleShape,
});

export const datePropsSchema = z.object({
  dateFormat: z
    .enum(['long', 'medium', 'short', 'weekday'])
    .default('long')
    .meta(
      meta({
        title: 'widgetFields.format',
        options: { ...dateFormatOptions, weekday: 'widgetFields.dateWeekdayExample' },
      }),
    ),
  timezone: timezoneField,
  ...styleShape,
});

export const textPropsSchema = z.object({
  text: z
    .string()
    .max(5000)
    .default('Sample text')
    .meta(meta({ title: 'widgetFields.text', ui: 'textarea' })),
  bold: z
    .boolean()
    .default(false)
    .meta(meta({ title: 'widgetFields.bold' })),
  verticalAlign: z
    .enum(['top', 'middle', 'bottom'])
    .default('middle')
    .meta(
      meta({
        title: 'widgetFields.verticalAlign',
        options: {
          top: 'widgetFields.alignTop',
          middle: 'widgetFields.alignMiddle',
          bottom: 'widgetFields.alignBottom',
        },
      }),
    ),
  ticker: z
    .boolean()
    .default(false)
    .meta(meta({ title: 'widgetFields.ticker' })),
  tickerSpeed: z
    .number()
    .min(20)
    .max(1000)
    .default(150)
    .meta(
      meta({
        title: 'widgetFields.tickerSpeed',
        description: 'widgetFields.pixelsPerSecond',
        showIf: { ticker: [true] },
      }),
    ),
  ...styleShape,
});

export const COUNTDOWN_UNITS = ['days', 'hours', 'minutes', 'seconds'] as const;

export const countdownPropsSchema = z.object({
  target: z
    .string()
    .datetime({ offset: true })
    .nullable()
    .default(null)
    .meta(meta({ title: 'widgetFields.countdownTarget', ui: 'datetime' })),
  label: z
    .string()
    .max(200)
    .default('')
    .meta(meta({ title: 'widgetFields.title', description: 'widgetFields.countdownLabelHint' })),
  units: z
    .array(z.enum(COUNTDOWN_UNITS))
    .min(1)
    .default([...COUNTDOWN_UNITS])
    .meta(
      meta({
        title: 'widgetFields.units',
        options: {
          days: 'widgetFields.unitDays',
          hours: 'widgetFields.unitHours',
          minutes: 'widgetFields.unitMinutes',
          seconds: 'widgetFields.unitSeconds',
        },
      }),
    ),
  afterText: z
    .string()
    .max(200)
    .default('')
    .meta(meta({ title: 'widgetFields.countdownAfterText' })),
  ...styleShape,
});

export const qrcodePropsSchema = z.object({
  value: z
    .string()
    .max(2000)
    .default('')
    .meta(meta({ title: 'widgetFields.qrValue', description: 'widgetFields.qrValueHint' })),
  caption: z
    .string()
    .max(200)
    .default('')
    .meta(meta({ title: 'widgetFields.caption' })),
  foreground: color('widgetFields.qrForeground', '#000000'),
  qrBackground: color('widgetFields.qrBackground', '#ffffff'),
  ...styleShape,
});

const locationSchema = z.object({
  name: z.string().max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type GeoLocation = z.output<typeof locationSchema>;

const httpUrlOrEmpty = z
  .string()
  .default('')
  .refine((u) => u === '' || /^https?:\/\//i.test(u), 'validation.invalidAddress');

const refreshMinutes = z
  .number()
  .int()
  .min(5)
  .max(1440)
  .default(10)
  .meta(meta({ title: 'widgetFields.refreshMinutes' }));

export const weatherPropsSchema = z.object({
  location: locationSchema
    .nullable()
    .default(null)
    .meta(meta({ title: 'widgetFields.location', ui: 'location' })),
  units: z
    .enum(['metric', 'imperial'])
    .default('metric')
    .meta(
      meta({ title: 'widgetFields.units', options: { metric: '°C, km/h', imperial: '°F, mph' } }),
    ),
  view: z
    .enum(['current', 'today', 'forecast-3', 'forecast-5'])
    .default('current')
    .meta(
      meta({
        title: 'widgetFields.weatherView',
        options: {
          current: 'widgetFields.weatherCurrent',
          today: 'widgetFields.weatherToday',
          'forecast-3': 'widgetFields.weatherForecast3',
          'forecast-5': 'widgetFields.weatherForecast5',
        },
      }),
    ),
  showIcon: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showIcons' })),
  ...styleShape,
});

export const feedPropsSchema = z.object({
  url: httpUrlOrEmpty.meta(meta({ title: 'widgetFields.feedUrl', ui: 'url' })),
  title: z
    .string()
    .max(100)
    .default('')
    .meta(meta({ title: 'widgetFields.heading', description: 'widgetFields.headingHint' })),
  mode: z
    .enum(['list', 'ticker', 'rotate'])
    .default('list')
    .meta(
      meta({
        title: 'widgetFields.mode',
        options: {
          list: 'widgetFields.feedList',
          ticker: 'widgetFields.feedTicker',
          rotate: 'widgetFields.feedRotate',
        },
      }),
    ),
  maxItems: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .meta(meta({ title: 'widgetFields.feedMaxItems' })),
  showImage: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showImages', showIf: { mode: ['list', 'rotate'] } })),
  showDate: z
    .boolean()
    .default(false)
    .meta(meta({ title: 'widgetFields.showDate' })),
  rotateMs: z
    .number()
    .int()
    .min(2000)
    .max(120_000)
    .default(8000)
    .meta(meta({ title: 'widgetFields.feedRotateMs', showIf: { mode: ['rotate'] } })),
  tickerSpeed: z
    .number()
    .min(20)
    .max(1000)
    .default(120)
    .meta(meta({ title: 'widgetFields.tickerSpeed', showIf: { mode: ['ticker'] } })),
  refreshMinutes,
  ...styleShape,
});

export const wordpressPropsSchema = z.object({
  siteUrl: httpUrlOrEmpty.meta(meta({ title: 'widgetFields.wpSiteUrl', ui: 'url' })),
  count: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .meta(meta({ title: 'widgetFields.wpCount' })),
  categories: z
    .array(z.number().int().positive())
    .max(50)
    .default([])
    .meta(
      meta({
        title: 'widgetFields.wpCategories',
        ui: 'wpCategories',
        description: 'widgetFields.wpCategoriesHint',
      }),
    ),
  search: z
    .string()
    .max(100)
    .default('')
    .meta(meta({ title: 'widgetFields.wpSearch', description: 'widgetFields.wpSearchHint' })),
  mode: z
    .enum(['list', 'article', 'image'])
    .default('list')
    .meta(
      meta({
        title: 'widgetFields.mode',
        options: {
          list: 'widgetFields.wpModeList',
          article: 'widgetFields.wpModeArticle',
          image: 'widgetFields.wpModeImage',
        },
      }),
    ),
  // List
  title: z
    .string()
    .max(100)
    .default('')
    .meta(meta({ title: 'widgetFields.heading', showIf: { mode: ['list'] } })),
  layout: z
    .enum(['rows', 'cards'])
    .default('rows')
    .meta(
      meta({
        title: 'widgetFields.wpLayout',
        options: { rows: 'widgetFields.wpRows', cards: 'widgetFields.wpCards' },
        showIf: { mode: ['list'] },
      }),
    ),
  showExcerpt: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showExcerpt', showIf: { mode: ['list'] } })),
  showImage: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showImages', showIf: { mode: ['list'] } })),
  // Post
  imagePosition: z
    .enum(['left', 'right', 'top', 'background'])
    .default('left')
    .meta(
      meta({
        title: 'widgetFields.imagePosition',
        options: {
          left: 'widgetFields.positionLeft',
          right: 'widgetFields.positionRight',
          top: 'widgetFields.positionTop',
          background: 'widgetFields.positionBackground',
        },
        showIf: { mode: ['article'] },
      }),
    ),
  textSource: z
    .enum(['excerpt', 'content'])
    .default('excerpt')
    .meta(
      meta({
        title: 'widgetFields.text',
        options: { excerpt: 'widgetFields.excerpt', content: 'widgetFields.content' },
        showIf: { mode: ['article'] },
      }),
    ),
  showAuthor: z
    .boolean()
    .default(false)
    .meta(meta({ title: 'widgetFields.showAuthor', showIf: { mode: ['article'] } })),
  // Image
  fit: z
    .enum(['cover', 'contain'])
    .default('cover')
    .meta(
      meta({
        title: 'widgetFields.fit',
        options: { cover: 'widgetFields.fitCover', contain: 'widgetFields.fitContain' },
        showIf: { mode: ['image'] },
      }),
    ),
  showTitle: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showTitleOverlay', showIf: { mode: ['image'] } })),
  fallback: z
    .enum(['skip', 'article'])
    .default('article')
    .meta(
      meta({
        title: 'widgetFields.wpFallback',
        options: { skip: 'widgetFields.wpFallbackSkip', article: 'widgetFields.wpFallbackArticle' },
        showIf: { mode: ['image'] },
      }),
    ),
  // Common
  showDate: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.showDate' })),
  showQr: z
    .boolean()
    .default(false)
    .meta(meta({ title: 'widgetFields.wpShowQr', showIf: { mode: ['article', 'image'] } })),
  rotateMs: z
    .number()
    .int()
    .min(2000)
    .max(120_000)
    .default(8000)
    .meta(
      meta({
        title: 'widgetFields.wpRotateMs',
        description: 'widgetFields.wpRotateMsHint',
        showIf: { mode: ['article', 'image'] },
      }),
    ),
  refreshMinutes,
  /** Internal use: post shown when the slideshow expands the widget. */
  postIndex: z
    .number()
    .int()
    .min(0)
    .nullable()
    .default(null)
    .meta(meta({ ui: 'hidden' })),
  ...styleShape,
});

export const counterPropsSchema = z.object({
  counterId: z
    .number()
    .int()
    .positive()
    .nullable()
    .default(null)
    .meta(
      meta({
        title: 'widgetFields.counter',
        ui: 'counter',
        description: 'widgetFields.counterHint',
      }),
    ),
  view: z
    .enum(['number', 'history', 'both'])
    .default('number')
    .meta(
      meta({
        title: 'widgetFields.counterView',
        options: {
          number: 'widgetFields.counterViewNumber',
          history: 'widgetFields.counterViewHistory',
          both: 'widgetFields.counterViewBoth',
        },
      }),
    ),
  title: z
    .string()
    .max(100)
    .default('Now serving')
    .meta(meta({ title: 'widgetFields.heading', description: 'widgetFields.headingEmptyHint' })),
  showLabel: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.counterShowLabel' })),
  digits: z
    .number()
    .int()
    .min(0)
    .max(6)
    .default(0)
    .meta(
      meta({ title: 'widgetFields.counterDigits', description: 'widgetFields.counterDigitsHint' }),
    ),
  historyCount: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .meta(
      meta({ title: 'widgetFields.counterHistoryCount', showIf: { view: ['history', 'both'] } }),
    ),
  showTime: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.counterShowTime', showIf: { view: ['history', 'both'] } })),
  highlight: z
    .boolean()
    .default(true)
    .meta(meta({ title: 'widgetFields.counterHighlight' })),
  chime: z
    .boolean()
    .default(false)
    .meta(
      meta({ title: 'widgetFields.counterChime', description: 'widgetFields.counterChimeHint' }),
    ),
  ...styleShape,
});

export const WIDGET_SCHEMAS = {
  clock: clockPropsSchema,
  date: datePropsSchema,
  text: textPropsSchema,
  countdown: countdownPropsSchema,
  qrcode: qrcodePropsSchema,
  weather: weatherPropsSchema,
  feed: feedPropsSchema,
  wordpress: wordpressPropsSchema,
  counter: counterPropsSchema,
} as const;

export type WidgetId = keyof typeof WIDGET_SCHEMAS;
export const WIDGET_IDS = Object.keys(WIDGET_SCHEMAS) as WidgetId[];
export type WidgetProps<W extends WidgetId> = z.output<(typeof WIDGET_SCHEMAS)[W]>;

/** Config of a widget slide (or layer). */
export const widgetConfigSchema = z.discriminatedUnion('widget', [
  z.object({
    widget: z.literal('clock'),
    props: clockPropsSchema.default(clockPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('date'),
    props: datePropsSchema.default(datePropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('text'),
    props: textPropsSchema.default(textPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('countdown'),
    props: countdownPropsSchema.default(countdownPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('qrcode'),
    props: qrcodePropsSchema.default(qrcodePropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('weather'),
    props: weatherPropsSchema.default(weatherPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('feed'),
    props: feedPropsSchema.default(feedPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('wordpress'),
    props: wordpressPropsSchema.default(wordpressPropsSchema.parse({})),
  }),
  z.object({
    widget: z.literal('counter'),
    props: counterPropsSchema.default(counterPropsSchema.parse({})),
  }),
]);
export type WidgetConfig = z.output<typeof widgetConfigSchema>;

export const defaultWidgetConfig = (widget: WidgetId): WidgetConfig =>
  widgetConfigSchema.parse({ widget, props: {} });

// ── Data sources ────────────────────────────────────────────────────────────

export const DATA_SOURCES = ['weather', 'feed', 'wordpress', 'counter'] as const;
export type DataSourceType = (typeof DATA_SOURCES)[number];

export interface DataSourceRef {
  source: DataSourceType;
  params: Record<string, string | number>;
}

/** Stable key of a source: same type and parameters → same cache, same data. */
export function dataSourceKey(ref: DataSourceRef): string {
  const params = Object.keys(ref.params)
    .sort()
    .map((k) => `${k}=${ref.params[k]}`)
    .join('&');
  return `${ref.source}:${params}`;
}

/** Data source used by a widget (null if it uses none or is not configured). */
export function widgetDataSource(config: WidgetConfig): DataSourceRef | null {
  switch (config.widget) {
    case 'weather': {
      const { location, units } = config.props;
      if (!location) return null;
      return {
        source: 'weather',
        params: { lat: round(location.lat), lon: round(location.lon), units },
      };
    }
    case 'feed': {
      const { url, maxItems, refreshMinutes } = config.props;
      if (!url) return null;
      return { source: 'feed', params: { url, maxItems, refreshMinutes } };
    }
    case 'wordpress': {
      const { siteUrl, count, categories, search, refreshMinutes } = config.props;
      if (!siteUrl) return null;
      return {
        source: 'wordpress',
        params: {
          site: siteUrl.replace(/\/+$/, ''),
          count,
          categories: [...categories].sort((a, b) => a - b).join(','),
          search,
          refreshMinutes,
        },
      };
    }
    case 'counter': {
      const { counterId } = config.props;
      return counterId ? { source: 'counter', params: { id: counterId } } : null;
    }
    default:
      return null;
  }
}

const round = (n: number) => Math.round(n * 100) / 100;

/** Source parameters received in the query string. */
export const dataSourceParamsSchemas = {
  counter: z.object({ id: z.coerce.number().int().positive() }),
  weather: z.object({
    lat: z.coerce.number().min(-90).max(90),
    lon: z.coerce.number().min(-180).max(180),
    units: z.enum(['metric', 'imperial']).default('metric'),
  }),
  feed: z.object({
    url: z
      .string()
      .url()
      .refine((u) => /^https?:\/\//i.test(u)),
    maxItems: z.coerce.number().int().min(1).max(20).default(5),
    refreshMinutes: z.coerce.number().int().min(5).max(1440).default(10),
  }),
  wordpress: z.object({
    site: z
      .string()
      .url()
      .refine((u) => /^https?:\/\//i.test(u)),
    count: z.coerce.number().int().min(1).max(20).default(5),
    categories: z
      .string()
      .regex(/^(\d+(,\d+)*)?$/)
      .default(''),
    search: z.string().max(100).default(''),
    refreshMinutes: z.coerce.number().int().min(5).max(1440).default(10),
  }),
} as const;

/** Normalized source data. */
export interface WeatherData {
  units: 'metric' | 'imperial';
  current: {
    temperature: number;
    weatherCode: number;
    windSpeed: number;
    humidity: number;
    isDay: boolean;
  };
  daily: {
    date: string;
    min: number;
    max: number;
    weatherCode: number;
    precipitationProbability: number | null;
  }[];
}

export interface FeedData {
  title: string;
  items: {
    title: string;
    link: string | null;
    date: string | null;
    summary: string;
    image: string | null;
  }[];
}

export interface WordPressImage {
  url: string;
  width: number | null;
  height: number | null;
  alt: string;
  sizes: Record<string, string>;
}

export interface WordPressPost {
  id: number;
  title: string;
  excerpt: string;
  content: string;
  date: string;
  author: string | null;
  categories: string[];
  link: string;
  image: WordPressImage | null;
}

export interface WordPressData {
  site: { name: string; url: string };
  posts: WordPressPost[];
}

export interface WidgetDataEnvelope {
  data: unknown;
  fetchedAt: number;
  error: string | null;
}

/** WMO weather codes → description (translation key) and icon type. */
export function weatherDescription(code: number): {
  label: TranslationKey;
  icon: 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';
} {
  if (code === 0) return { label: 'weather.clear', icon: 'sun' };
  if (code <= 2)
    return { label: code === 1 ? 'weather.mainlyClear' : 'weather.partlyCloudy', icon: 'partly' };
  if (code === 3) return { label: 'weather.overcast', icon: 'cloud' };
  if (code <= 48) return { label: 'weather.fog', icon: 'fog' };
  if (code <= 57) return { label: 'weather.drizzle', icon: 'drizzle' };
  if (code <= 67 || (code >= 80 && code <= 82))
    return { label: code >= 80 ? 'weather.showers' : 'weather.rain', icon: 'rain' };
  if (code <= 77 || code === 85 || code === 86) return { label: 'weather.snow', icon: 'snow' };
  if (code >= 95) return { label: 'weather.thunderstorm', icon: 'storm' };
  return { label: 'weather.variable', icon: 'partly' };
}
