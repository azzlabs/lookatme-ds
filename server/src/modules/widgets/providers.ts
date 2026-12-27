import type {
  FeedData,
  GeoLocation,
  WeatherData,
  WordPressData,
  WordPressPost,
  Message,
} from '@lookatme/shared';
import { XMLParser } from 'fast-xml-parser';
import { AppError } from '../../lib/errors.js';
import type { Fetcher } from '../../lib/outbound.js';
import { decodeEntities, firstImageSrc, stripHtml, truncate } from '../../lib/text.js';

/** JSON from an external response, with readable errors. */
function json<T>(res: { status: number; body: string }, service: string): T {
  if (res.status === 404) {
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.notFound404', undefined, { service });
  }
  if (res.status >= 400) {
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.serviceError', undefined, {
      service,
      status: res.status,
    });
  }
  try {
    return JSON.parse(res.body) as T;
  } catch {
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.invalidResponse', undefined, {
      service,
    });
  }
}

// ── Weather (Open-Meteo, no API key) ────────────────────────────────────────

export async function fetchWeather(
  fetcher: Fetcher,
  p: { lat: number; lon: number; units: 'metric' | 'imperial' },
): Promise<WeatherData> {
  const q = new URLSearchParams({
    latitude: String(p.lat),
    longitude: String(p.lon),
    current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,is_day',
    daily: 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max',
    timezone: 'auto',
    forecast_days: '6',
    ...(p.units === 'imperial' ? { temperature_unit: 'fahrenheit', wind_speed_unit: 'mph' } : {}),
  });
  const d = json<{
    current: {
      temperature_2m: number;
      relative_humidity_2m: number;
      weather_code: number;
      wind_speed_10m: number;
      is_day: number;
    };
    daily: {
      time: string[];
      weather_code: number[];
      temperature_2m_max: number[];
      temperature_2m_min: number[];
      precipitation_probability_max?: (number | null)[];
    };
  }>(
    await fetcher(`https://api.open-meteo.com/v1/forecast?${q}`, { accept: 'application/json' }),
    'Meteo',
  );
  return {
    units: p.units,
    current: {
      temperature: d.current.temperature_2m,
      weatherCode: d.current.weather_code,
      windSpeed: d.current.wind_speed_10m,
      humidity: d.current.relative_humidity_2m,
      isDay: d.current.is_day === 1,
    },
    daily: d.daily.time.map((date, i) => ({
      date,
      min: d.daily.temperature_2m_min[i]!,
      max: d.daily.temperature_2m_max[i]!,
      weatherCode: d.daily.weather_code[i]!,
      precipitationProbability: d.daily.precipitation_probability_max?.[i] ?? null,
    })),
  };
}

export async function geocode(fetcher: Fetcher, name: string): Promise<GeoLocation[]> {
  const q = new URLSearchParams({ name, count: '8', language: 'it', format: 'json' });
  const d = json<{
    results?: {
      name: string;
      latitude: number;
      longitude: number;
      admin1?: string;
      country?: string;
    }[];
  }>(
    await fetcher(`https://geocoding-api.open-meteo.com/v1/search?${q}`, {
      accept: 'application/json',
    }),
    'Open-Meteo',
  );
  return (d.results ?? []).map((r) => ({
    name: [r.name, r.admin1, r.country].filter(Boolean).join(', '),
    lat: r.latitude,
    lon: r.longitude,
  }));
}

// ── RSS / Atom feeds ────────────────────────────────────────────────────────

const xml = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@',
  textNodeName: '#text',
  processEntities: true,
  htmlEntities: true,
});

const asArray = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];
const text = (v: unknown): string => {
  if (v === undefined || v === null) return '';
  if (typeof v === 'string' || typeof v === 'number') return String(v);
  if (typeof v === 'object' && '#text' in (v as object))
    return String((v as { '#text': unknown })['#text']);
  return '';
};
const isoDate = (v: string): string | null => {
  const t = Date.parse(v);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
};

export function parseFeed(body: string, maxItems: number): FeedData {
  let doc: Record<string, unknown>;
  try {
    doc = xml.parse(body) as Record<string, unknown>;
  } catch {
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.feedInvalidXml');
  }
  const rss =
    (doc.rss as { channel?: Record<string, unknown> } | undefined)?.channel ??
    (doc['rdf:RDF'] as Record<string, unknown> | undefined);
  if (rss) {
    const items = asArray(rss.item as Record<string, unknown> | Record<string, unknown>[]).slice(
      0,
      maxItems,
    );
    return {
      title: stripHtml(text(rss.title)),
      items: items.map((it) => {
        const description = text(it.description) || text(it['content:encoded']);
        const media = (it['media:content'] ?? it['media:thumbnail']) as
          { '@url'?: string } | { '@url'?: string }[] | undefined;
        const enclosure = it.enclosure as { '@url'?: string; '@type'?: string } | undefined;
        const image =
          asArray(media)[0]?.['@url'] ??
          (enclosure?.['@type']?.startsWith('image/') ? enclosure['@url'] : undefined) ??
          firstImageSrc(text(it['content:encoded']) || description);
        return {
          title: stripHtml(text(it.title)),
          link: text(it.link) || null,
          date: isoDate(text(it.pubDate) || text(it['dc:date'])),
          summary: truncate(stripHtml(description), 400),
          image: image ?? null,
        };
      }),
    };
  }
  const feed = doc.feed as Record<string, unknown> | undefined;
  if (feed) {
    const entries = asArray(
      feed.entry as Record<string, unknown> | Record<string, unknown>[],
    ).slice(0, maxItems);
    return {
      title: stripHtml(text(feed.title)),
      items: entries.map((e) => {
        const links = asArray(
          e.link as { '@href'?: string; '@rel'?: string } | { '@href'?: string; '@rel'?: string }[],
        );
        const link = links.find((l) => !l['@rel'] || l['@rel'] === 'alternate')?.['@href'] ?? null;
        const content = text(e.content) || text(e.summary);
        const media = e['media:thumbnail'] as { '@url'?: string } | undefined;
        return {
          title: stripHtml(text(e.title)),
          link,
          date: isoDate(text(e.published) || text(e.updated)),
          summary: truncate(stripHtml(content), 400),
          image: media?.['@url'] ?? firstImageSrc(content),
        };
      }),
    };
  }
  throw new AppError('VALIDATION_ERROR', 'errors.widgets.notAFeed');
}

export async function fetchFeed(
  fetcher: Fetcher,
  p: { url: string; maxItems: number },
): Promise<FeedData> {
  const res = await fetcher(p.url, {
    accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5',
  });
  if (res.status >= 400) {
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.serviceError', undefined, {
      service: 'Feed',
      status: res.status,
    });
  }
  return parseFeed(res.body, p.maxItems);
}

// ── WordPress (public REST API) ─────────────────────────────────────────────

interface WpPost {
  id: number;
  date_gmt: string;
  link: string;
  title: { rendered: string };
  excerpt: { rendered: string };
  content: { rendered: string };
  _embedded?: {
    author?: { name?: string }[];
    'wp:featuredmedia'?: {
      source_url?: string;
      alt_text?: string;
      media_details?: {
        width?: number;
        height?: number;
        sizes?: Record<string, { source_url: string }>;
      };
    }[];
    'wp:term'?: { taxonomy: string; name: string }[][];
  };
}

export function normalizeWpPost(p: WpPost): WordPressPost {
  const media = p._embedded?.['wp:featuredmedia']?.[0];
  const sizes = Object.fromEntries(
    Object.entries(media?.media_details?.sizes ?? {}).map(([k, v]) => [k, v.source_url]),
  );
  return {
    id: p.id,
    title: stripHtml(p.title?.rendered ?? ''),
    excerpt: truncate(stripHtml(p.excerpt?.rendered ?? ''), 600),
    content: truncate(stripHtml(p.content?.rendered ?? ''), 3000),
    date: p.date_gmt ? `${p.date_gmt}Z` : new Date().toISOString(),
    author: p._embedded?.author?.[0]?.name ?? null,
    categories: (p._embedded?.['wp:term'] ?? [])
      .flat()
      .filter((t) => t?.taxonomy === 'category')
      .map((t) => decodeEntities(t.name)),
    link: p.link,
    image: media?.source_url
      ? {
          url: media.source_url,
          width: media.media_details?.width ?? null,
          height: media.media_details?.height ?? null,
          alt: media.alt_text ?? '',
          sizes,
        }
      : null,
  };
}

export async function fetchWordPress(
  fetcher: Fetcher,
  p: { site: string; count: number; categories: string; search: string },
): Promise<WordPressData> {
  const base = p.site.replace(/\/+$/, '');
  const q = new URLSearchParams({ per_page: String(p.count), _embed: '1' });
  if (p.categories) q.set('categories', p.categories);
  if (p.search) q.set('search', p.search);
  const [postsRes, siteRes] = await Promise.all([
    fetcher(`${base}/wp-json/wp/v2/posts?${q}`, { accept: 'application/json' }),
    fetcher(`${base}/wp-json/`, { accept: 'application/json', maxBytes: 2 * 1024 * 1024 }).catch(
      () => null,
    ),
  ]);
  const posts = json<WpPost[]>(postsRes, 'WordPress');
  if (!Array.isArray(posts))
    throw new AppError('VALIDATION_ERROR', 'errors.widgets.wordpressUnexpected');
  let name = new URL(base).hostname;
  if (siteRes && siteRes.status < 400) {
    try {
      name = decodeEntities((JSON.parse(siteRes.body) as { name?: string }).name || name);
    } catch {
      // site name not available: use the domain
    }
  }
  return { site: { name, url: base }, posts: posts.map(normalizeWpPost) };
}

export async function fetchWpCategories(fetcher: Fetcher, site: string) {
  const base = site.replace(/\/+$/, '');
  const list = json<{ id: number; name: string; count: number }[]>(
    await fetcher(
      `${base}/wp-json/wp/v2/categories?per_page=100&_fields=id,name,count&orderby=count&order=desc`,
      {
        accept: 'application/json',
      },
    ),
    'WordPress',
  );
  return list.map((c) => ({ id: c.id, name: decodeEntities(c.name), count: c.count }));
}

// ── Web page check (frame slides) ──────────────────────────────────────────

export interface FrameCheck {
  reachable: boolean;
  status: number | null;
  embeddable: boolean;
  reason: Message;
}

/** Can the page be shown inside an iframe? (X-Frame-Options and CSP frame-ancestors) */
export async function checkFrame(fetcher: Fetcher, url: string): Promise<FrameCheck> {
  let res;
  try {
    res = await fetcher(url, { accept: 'text/html', maxBytes: 2 * 1024 * 1024 });
  } catch (err) {
    const reason: Message =
      err instanceof AppError
        ? { key: err.key, params: err.params }
        : { key: 'frameCheck.unreachable', params: { reason: (err as Error).message } };
    return { reachable: false, status: null, embeddable: false, reason };
  }
  if (res.status >= 400) {
    return {
      reachable: false,
      status: res.status,
      embeddable: false,
      reason: { key: 'frameCheck.httpError', params: { status: res.status } },
    };
  }
  const xfo = res.headers.get('x-frame-options')?.toLowerCase() ?? '';
  if (xfo.includes('deny') || xfo.includes('sameorigin')) {
    return {
      reachable: true,
      status: res.status,
      embeddable: false,
      reason: { key: 'frameCheck.xFrameOptions', params: { value: xfo.toUpperCase() } },
    };
  }
  const csp = res.headers.get('content-security-policy') ?? '';
  const fa = /frame-ancestors([^;]*)/i.exec(csp)?.[1]?.trim();
  if (fa !== undefined && !/(^|\s)\*(\s|$)/.test(fa)) {
    return {
      reachable: true,
      status: res.status,
      embeddable: false,
      reason: fa
        ? { key: 'frameCheck.frameAncestors', params: { sources: fa } }
        : { key: 'frameCheck.frameAncestorsNone' },
    };
  }
  return {
    reachable: true,
    status: res.status,
    embeddable: true,
    reason: { key: 'frameCheck.ok' },
  };
}
