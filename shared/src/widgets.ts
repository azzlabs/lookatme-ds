import { z } from 'zod';

/**
 * Widget (vedi specs/10-widget.md). Gli schemi delle proprietà sono condivisi: il server li usa
 * per validare, la dashboard per generare il form (via JSON Schema e i metadati `meta`).
 *
 * Metadati usati dal form:
 * - `title`, `description`: etichetta e suggerimento;
 * - `options`: etichette dei valori di un'enum;
 * - `ui`: controllo speciale (`color`, `colorOrTransparent`, `textarea`, `timezone`, `datetime`,
 *   `location`, `wpCategories`, `url`);
 * - `group`: sezione del form (`Stile` per le proprietà comuni);
 * - `showIf`: mostra il campo solo se un altro campo ha uno dei valori indicati.
 */

const color = (title: string, def: string) =>
  z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/, 'Colore non valido')
    .default(def)
    .meta({ title, ui: 'color' });

/** Proprietà di stile comuni a tutti i widget. */
const styleShape = {
  fontFamily: z
    .enum(['Nunito', 'system-ui', 'Georgia', 'monospace'])
    .default('Nunito')
    .meta({
      title: 'Carattere',
      group: 'Stile',
      options: {
        Nunito: 'Nunito',
        'system-ui': 'Di sistema',
        Georgia: 'Con grazie',
        monospace: 'Monospaziato',
      },
    }),
  color: color('Colore del testo', '#ffffff').meta({
    title: 'Colore del testo',
    ui: 'color',
    group: 'Stile',
  }),
  background: z
    .string()
    .regex(/^(#[0-9a-fA-F]{6}|transparent)$/, 'Colore non valido')
    .default('transparent')
    .meta({ title: 'Sfondo', ui: 'colorOrTransparent', group: 'Stile' }),
  align: z
    .enum(['left', 'center', 'right'])
    .default('center')
    .meta({
      title: 'Allineamento',
      group: 'Stile',
      options: { left: 'Sinistra', center: 'Centro', right: 'Destra' },
    }),
  scale: z.number().min(0.25).max(4).default(1).meta({
    title: 'Dimensione del testo',
    description: '1 = automatica',
    group: 'Stile',
    ui: 'scale',
  }),
};

const timezoneField = z
  .string()
  .nullable()
  .default(null)
  .meta({ title: 'Fuso orario', description: 'Vuoto = fuso orario globale', ui: 'timezone' });

export const clockPropsSchema = z.object({
  style: z
    .enum(['digital', 'analog'])
    .default('digital')
    .meta({ title: 'Aspetto', options: { digital: 'Digitale', analog: 'Analogico' } }),
  format: z
    .enum(['HH:mm', 'HH:mm:ss', 'h:mm a'])
    .default('HH:mm')
    .meta({
      title: 'Formato',
      options: { 'HH:mm': '14:30', 'HH:mm:ss': '14:30:15', 'h:mm a': '2:30 PM' },
      showIf: { style: ['digital'] },
    }),
  showDate: z.boolean().default(true).meta({ title: 'Mostra la data' }),
  dateFormat: z
    .enum(['long', 'medium', 'short'])
    .default('long')
    .meta({
      title: 'Formato della data',
      options: { long: 'domenica 15 novembre', medium: '15 nov 2026', short: '15/11/2026' },
      showIf: { showDate: [true] },
    }),
  timezone: timezoneField,
  ...styleShape,
});

export const datePropsSchema = z.object({
  dateFormat: z
    .enum(['long', 'medium', 'short', 'weekday'])
    .default('long')
    .meta({
      title: 'Formato',
      options: {
        long: 'domenica 15 novembre',
        medium: '15 nov 2026',
        short: '15/11/2026',
        weekday: 'domenica',
      },
    }),
  timezone: timezoneField,
  ...styleShape,
});

export const textPropsSchema = z.object({
  text: z.string().max(5000).default('Testo di esempio').meta({ title: 'Testo', ui: 'textarea' }),
  bold: z.boolean().default(false).meta({ title: 'Grassetto' }),
  verticalAlign: z
    .enum(['top', 'middle', 'bottom'])
    .default('middle')
    .meta({
      title: 'Posizione verticale',
      options: { top: 'In alto', middle: 'Al centro', bottom: 'In basso' },
    }),
  ticker: z.boolean().default(false).meta({ title: 'Scorrimento orizzontale (ticker)' }),
  tickerSpeed: z
    .number()
    .min(20)
    .max(1000)
    .default(150)
    .meta({
      title: 'Velocità del ticker',
      description: 'Pixel al secondo',
      showIf: { ticker: [true] },
    }),
  ...styleShape,
});

export const COUNTDOWN_UNITS = ['days', 'hours', 'minutes', 'seconds'] as const;

export const countdownPropsSchema = z.object({
  target: z
    .string()
    .datetime({ offset: true, message: 'Data e ora non valide' })
    .nullable()
    .default(null)
    .meta({ title: 'Data e ora di arrivo', ui: 'datetime' }),
  label: z
    .string()
    .max(200)
    .default('')
    .meta({ title: 'Titolo', description: 'Es. “Mancano al Black Friday”' }),
  units: z
    .array(z.enum(COUNTDOWN_UNITS))
    .min(1)
    .default([...COUNTDOWN_UNITS])
    .meta({
      title: 'Unità',
      options: { days: 'Giorni', hours: 'Ore', minutes: 'Minuti', seconds: 'Secondi' },
    }),
  afterText: z.string().max(200).default('').meta({ title: 'Testo dopo la scadenza' }),
  ...styleShape,
});

export const qrcodePropsSchema = z.object({
  value: z
    .string()
    .max(2000)
    .default('')
    .meta({ title: 'Contenuto', description: 'Un indirizzo web o un testo' }),
  caption: z.string().max(200).default('').meta({ title: 'Didascalia' }),
  foreground: color('Colore dei moduli', '#000000'),
  qrBackground: color('Sfondo del codice', '#ffffff'),
  ...styleShape,
});

const locationSchema = z.object({
  name: z.string().max(200),
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
});
export type GeoLocation = z.output<typeof locationSchema>;

export const weatherPropsSchema = z.object({
  location: locationSchema.nullable().default(null).meta({ title: 'Località', ui: 'location' }),
  units: z
    .enum(['metric', 'imperial'])
    .default('metric')
    .meta({ title: 'Unità', options: { metric: '°C, km/h', imperial: '°F, mph' } }),
  view: z
    .enum(['current', 'today', 'forecast-3', 'forecast-5'])
    .default('current')
    .meta({
      title: 'Vista',
      options: {
        current: 'Condizioni attuali',
        today: 'Oggi',
        'forecast-3': 'Previsioni 3 giorni',
        'forecast-5': 'Previsioni 5 giorni',
      },
    }),
  showIcon: z.boolean().default(true).meta({ title: 'Mostra le icone' }),
  ...styleShape,
});

export const feedPropsSchema = z.object({
  url: z
    .string()
    .default('')
    .refine((u) => u === '' || /^https?:\/\//i.test(u), 'Indirizzo non valido')
    .meta({ title: 'Indirizzo del feed RSS/Atom', ui: 'url' }),
  title: z
    .string()
    .max(100)
    .default('')
    .meta({ title: 'Intestazione', description: 'Es. “Ultime notizie”' }),
  mode: z
    .enum(['list', 'ticker', 'rotate'])
    .default('list')
    .meta({
      title: 'Modalità',
      options: { list: 'Elenco', ticker: 'Ticker scorrevole', rotate: 'Una notizia alla volta' },
    }),
  maxItems: z.number().int().min(1).max(20).default(5).meta({ title: 'Numero di notizie' }),
  showImage: z
    .boolean()
    .default(true)
    .meta({ title: 'Mostra le immagini', showIf: { mode: ['list', 'rotate'] } }),
  showDate: z.boolean().default(false).meta({ title: 'Mostra la data' }),
  rotateMs: z
    .number()
    .int()
    .min(2000)
    .max(120_000)
    .default(8000)
    .meta({ title: 'Cambio notizia ogni (ms)', showIf: { mode: ['rotate'] } }),
  tickerSpeed: z
    .number()
    .min(20)
    .max(1000)
    .default(120)
    .meta({ title: 'Velocità del ticker', showIf: { mode: ['ticker'] } }),
  refreshMinutes: z
    .number()
    .int()
    .min(5)
    .max(1440)
    .default(10)
    .meta({ title: 'Aggiorna ogni (minuti)' }),
  ...styleShape,
});

export const wordpressPropsSchema = z.object({
  siteUrl: z
    .string()
    .default('')
    .refine((u) => u === '' || /^https?:\/\//i.test(u), 'Indirizzo non valido')
    .meta({ title: 'Indirizzo del sito WordPress', ui: 'url' }),
  count: z.number().int().min(1).max(20).default(5).meta({ title: 'Numero di articoli' }),
  categories: z
    .array(z.number().int().positive())
    .max(50)
    .default([])
    .meta({ title: 'Categorie', ui: 'wpCategories', description: 'Nessuna = tutte' }),
  search: z
    .string()
    .max(100)
    .default('')
    .meta({ title: 'Cerca', description: 'Solo articoli che contengono queste parole' }),
  mode: z
    .enum(['list', 'article', 'image'])
    .default('list')
    .meta({
      title: 'Modalità',
      options: {
        list: 'Elenco con anteprime',
        article: 'Un articolo per slide',
        image: 'Immagine a tutto schermo',
      },
    }),
  // Elenco
  title: z
    .string()
    .max(100)
    .default('')
    .meta({ title: 'Intestazione', showIf: { mode: ['list'] } }),
  layout: z
    .enum(['rows', 'cards'])
    .default('rows')
    .meta({
      title: 'Disposizione',
      options: { rows: 'Righe', cards: 'Schede' },
      showIf: { mode: ['list'] },
    }),
  showExcerpt: z
    .boolean()
    .default(true)
    .meta({ title: "Mostra l'estratto", showIf: { mode: ['list'] } }),
  showImage: z
    .boolean()
    .default(true)
    .meta({ title: 'Mostra le immagini', showIf: { mode: ['list'] } }),
  // Articolo
  imagePosition: z
    .enum(['left', 'right', 'top', 'background'])
    .default('left')
    .meta({
      title: "Posizione dell'immagine",
      options: {
        left: 'A sinistra',
        right: 'A destra',
        top: 'In alto',
        background: 'Sullo sfondo',
      },
      showIf: { mode: ['article'] },
    }),
  textSource: z
    .enum(['excerpt', 'content'])
    .default('excerpt')
    .meta({
      title: 'Testo',
      options: { excerpt: 'Estratto', content: 'Contenuto' },
      showIf: { mode: ['article'] },
    }),
  showAuthor: z
    .boolean()
    .default(false)
    .meta({ title: "Mostra l'autore", showIf: { mode: ['article'] } }),
  // Immagine
  fit: z
    .enum(['cover', 'contain'])
    .default('cover')
    .meta({
      title: 'Adattamento',
      options: { cover: 'Riempi', contain: 'Adatta' },
      showIf: { mode: ['image'] },
    }),
  showTitle: z
    .boolean()
    .default(true)
    .meta({ title: 'Titolo in sovrimpressione', showIf: { mode: ['image'] } }),
  fallback: z
    .enum(['skip', 'article'])
    .default('article')
    .meta({
      title: 'Articoli senza immagine',
      options: { skip: 'Saltali', article: 'Mostrali come articolo' },
      showIf: { mode: ['image'] },
    }),
  // Comuni
  showDate: z.boolean().default(true).meta({ title: 'Mostra la data' }),
  showQr: z
    .boolean()
    .default(false)
    .meta({ title: "QR code con il link all'articolo", showIf: { mode: ['article', 'image'] } }),
  rotateMs: z
    .number()
    .int()
    .min(2000)
    .max(120_000)
    .default(8000)
    .meta({
      title: 'Cambio articolo ogni (ms)',
      description: 'Solo fuori dallo slideshow: nello slideshow ogni articolo diventa una slide',
      showIf: { mode: ['article', 'image'] },
    }),
  refreshMinutes: z
    .number()
    .int()
    .min(5)
    .max(1440)
    .default(10)
    .meta({ title: 'Aggiorna ogni (minuti)' }),
  /** Uso interno: articolo mostrato quando lo slideshow espande il widget. */
  postIndex: z.number().int().min(0).nullable().default(null).meta({ ui: 'hidden' }),
  ...styleShape,
});

export const counterPropsSchema = z.object({
  counterId: z.number().int().positive().nullable().default(null).meta({
    title: 'Contatore',
    ui: 'counter',
    description: 'Si gestisce in Gestione → Contatori',
  }),
  view: z
    .enum(['number', 'history', 'both'])
    .default('number')
    .meta({
      title: 'Cosa mostrare',
      options: {
        number: 'Il numero chiamato',
        history: 'Lo storico delle chiamate',
        both: 'Numero e storico',
      },
    }),
  title: z
    .string()
    .max(100)
    .default('Numero servito')
    .meta({ title: 'Intestazione', description: 'Vuota = nessuna' }),
  showLabel: z
    .boolean()
    .default(true)
    .meta({ title: 'Mostra chi ha chiamato (targhetta, es. "Sportello 2")' }),
  digits: z
    .number()
    .int()
    .min(0)
    .max(6)
    .default(0)
    .meta({ title: 'Cifre minime', description: 'Es. 3 → 007; 0 = come il numero' }),
  historyCount: z
    .number()
    .int()
    .min(1)
    .max(20)
    .default(5)
    .meta({ title: 'Chiamate nello storico', showIf: { view: ['history', 'both'] } }),
  showTime: z
    .boolean()
    .default(true)
    .meta({ title: "Mostra l'ora delle chiamate", showIf: { view: ['history', 'both'] } }),
  highlight: z.boolean().default(true).meta({ title: 'Evidenzia il nuovo numero' }),
  chime: z.boolean().default(false).meta({
    title: 'Suono a ogni chiamata',
    description: "Sul dispositivo dello schermo deve essere permesso l'audio automatico",
  }),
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

export const WIDGET_LABELS: Record<WidgetId, { name: string; description: string }> = {
  clock: { name: 'Orologio', description: 'Ora corrente, digitale o analogica.' },
  date: { name: 'Data', description: 'La data di oggi.' },
  text: { name: 'Testo', description: 'Un testo, anche scorrevole come un ticker.' },
  countdown: { name: 'Conto alla rovescia', description: 'Il tempo che manca a una data.' },
  qrcode: { name: 'QR code', description: 'Un codice da inquadrare con il telefono.' },
  weather: { name: 'Meteo', description: 'Condizioni attuali e previsioni (Open-Meteo).' },
  feed: { name: 'Notizie RSS', description: 'Titoli da un feed RSS o Atom.' },
  wordpress: { name: 'WordPress', description: 'Gli ultimi articoli di un sito WordPress.' },
  counter: {
    name: 'Chiama numero',
    description: 'Il numero chiamato dagli operatori (e lo storico), in tempo reale.',
  },
};

/** Config di una slide (o di un livello) widget. */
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

// ── Sorgenti di dati ────────────────────────────────────────────────────────

export const DATA_SOURCES = ['weather', 'feed', 'wordpress', 'counter'] as const;
export type DataSourceType = (typeof DATA_SOURCES)[number];

export interface DataSourceRef {
  source: DataSourceType;
  params: Record<string, string | number>;
}

/** Chiave stabile di una sorgente: stesso tipo e parametri → stessa cache, stessi dati. */
export function dataSourceKey(ref: DataSourceRef): string {
  const params = Object.keys(ref.params)
    .sort()
    .map((k) => `${k}=${ref.params[k]}`)
    .join('&');
  return `${ref.source}:${params}`;
}

/** Sorgente di dati usata da un widget (null se non ne usa o non è configurato). */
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

/** Parametri di una sorgente ricevuti in query string. */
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

/** Dati normalizzati delle sorgenti. */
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

/** Codici meteo WMO → descrizione italiana e tipo di icona. */
export function weatherDescription(code: number): {
  label: string;
  icon: 'sun' | 'partly' | 'cloud' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'storm';
} {
  if (code === 0) return { label: 'Sereno', icon: 'sun' };
  if (code <= 2)
    return {
      label: code === 1 ? 'Prevalentemente sereno' : 'Parzialmente nuvoloso',
      icon: 'partly',
    };
  if (code === 3) return { label: 'Coperto', icon: 'cloud' };
  if (code <= 48) return { label: 'Nebbia', icon: 'fog' };
  if (code <= 57) return { label: 'Pioviggine', icon: 'drizzle' };
  if (code <= 67 || (code >= 80 && code <= 82))
    return { label: code >= 80 ? 'Rovesci' : 'Pioggia', icon: 'rain' };
  if (code <= 77 || code === 85 || code === 86) return { label: 'Neve', icon: 'snow' };
  if (code >= 95) return { label: 'Temporale', icon: 'storm' };
  return { label: 'Variabile', icon: 'partly' };
}
