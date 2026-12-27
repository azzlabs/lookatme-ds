import { createHash } from 'node:crypto';
import {
  dataSourceKey,
  widgetConfigsOf,
  widgetDataSource,
  type DataSourceRef,
  effectiveDurationMs,
  playsUntilEnd,
  type Manifest,
  type ManifestChannel,
  type RenderMediaDto,
  type RenderSlideDto,
} from '@lookatme/shared';
import { and, asc, eq, gt, inArray, isNull, or } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import {
  channels,
  channelSlides,
  media,
  slideMedia,
  slides,
  type screens,
} from '../../db/schema.js';
import { getSettings } from '../../lib/settings.js';
import { toRenderMedia } from '../media/service.js';
import { rulesForScreen } from '../schedules/service.js';
import { includedClosure } from '../slides/refs.js';

type ScreenRow = typeof screens.$inferSelect;

interface ChannelBundle {
  channels: Record<number, ManifestChannel>;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
}

/**
 * Channels with enabled items, slides and media resolved.
 * Disabled or already expired items are not included; future ones are
 * (the player activates them at the right time).
 */
export function loadChannelBundle(db: Db, channelIds: number[], now = Date.now()): ChannelBundle {
  const out: ChannelBundle = { channels: {}, slides: {}, media: {} };
  const ids = [...new Set(channelIds)];
  if (!ids.length) return out;

  const channelRows = db.select().from(channels).where(inArray(channels.id, ids)).all();
  const itemRows = db
    .select()
    .from(channelSlides)
    .where(
      and(
        inArray(channelSlides.channelId, ids),
        eq(channelSlides.isEnabled, true),
        or(isNull(channelSlides.validTo), gt(channelSlides.validTo, now)),
      ),
    )
    .orderBy(asc(channelSlides.channelId), asc(channelSlides.position), asc(channelSlides.id))
    .all();

  // Slides of the items plus those included by compositions (nested ones too).
  const itemSlideIds = [...new Set(itemRows.map((i) => i.slideId))];
  const slideIds = [...new Set([...itemSlideIds, ...includedClosure(db, itemSlideIds)])];
  const slideRows = slideIds.length
    ? db.select().from(slides).where(inArray(slides.id, slideIds)).all()
    : [];
  const mediaRows = slideIds.length
    ? [
        ...new Map(
          db
            .select({ m: media })
            .from(slideMedia)
            .innerJoin(media, eq(media.id, slideMedia.mediaId))
            .where(inArray(slideMedia.slideId, slideIds))
            .all()
            .map((r) => [r.m.id, r.m]),
        ).values(),
      ]
    : [];

  const mediaById = new Map(mediaRows.map((m) => [m.id, m]));
  for (const m of mediaRows) out.media[m.id] = toRenderMedia(m);
  const slideById = new Map(slideRows.map((s) => [s.id, s]));
  for (const s of slideRows) out.slides[s.id] = { id: s.id, type: s.type, config: s.config };

  for (const c of channelRows) {
    out.channels[c.id] = {
      id: c.id,
      name: c.name,
      layout: c.layout,
      layoutOptions: c.layoutOptions,
      background: c.background,
      items: [],
    };
  }
  for (const i of itemRows) {
    const s = slideById.get(i.slideId);
    const ch = out.channels[i.channelId];
    if (!s || !ch) continue;
    const mediaId = 'mediaId' in s.config ? s.config.mediaId : null;
    const mediaDuration = mediaId ? (mediaById.get(mediaId)?.durationMs ?? null) : null;
    ch.items.push({
      itemId: i.id,
      slideId: i.slideId,
      durationMs: effectiveDurationMs(i, s, mediaDuration),
      untilEnd: playsUntilEnd(i, s),
      validFrom: i.validFrom,
      validTo: i.validTo,
    });
  }
  return out;
}

/** Data sources used by the slides' widgets. */
export function dataSourcesOf(
  slidesById: Record<number, RenderSlideDto>,
): Record<string, DataSourceRef> {
  const out: Record<string, DataSourceRef> = {};
  for (const s of Object.values(slidesById)) {
    for (const w of widgetConfigsOf(s)) {
      const ref = widgetDataSource(w);
      if (ref) out[dataSourceKey(ref)] = ref;
    }
  }
  return out;
}

export function manifestVersion(content: Omit<Manifest, 'version' | 'generatedAt'>): string {
  return createHash('sha1').update(JSON.stringify(content)).digest('hex').slice(0, 16);
}

/** Complete manifest of a screen (see specs/06-screens-player.md#manifest). */
export function buildManifest(db: Db, screen: ScreenRow): Manifest {
  const { timezone, screenLanguage: language } = getSettings(db);
  const rules = rulesForScreen(db, screen.id, timezone);
  const channelIds = [
    ...(screen.defaultChannelId ? [screen.defaultChannelId] : []),
    ...rules.map((r) => r.channelId),
  ];
  const bundle = loadChannelBundle(db, channelIds);
  const content: Omit<Manifest, 'version' | 'generatedAt'> = {
    timezone,
    language,
    screen: {
      id: screen.id,
      name: screen.name,
      location: screen.location,
      width: screen.width,
      height: screen.height,
      orientation: screen.orientation,
    },
    defaultChannelId: screen.defaultChannelId,
    schedules: rules,
    ...bundle,
    dataSources: dataSourcesOf(bundle.slides),
  };
  return { version: manifestVersion(content), generatedAt: Date.now(), ...content };
}
