import { randomUUID } from 'node:crypto';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import type { FrameConfig } from '@lookatme/shared';
import { eq, inArray } from 'drizzle-orm';
import type { Db } from '../../db/index.js';
import { slides } from '../../db/schema.js';
import { removeQuietly, writeImageThumb } from '../../lib/files.js';
import type { Fetcher } from '../../lib/outbound.js';
import { decodeEntities } from '../../lib/text.js';
import type { Tx } from '../tags/service.js';

/**
 * Miniature delle slide "pagina web" (vedi specs/08-slide.md#thumbnail).
 * Il contenuto di un iframe di un altro sito non si può catturare: si usa l'immagine
 * di anteprima che il sito dichiara per la condivisione (og:image / twitter:image).
 */

const PREFIX = 'frames/';

/** Immagine di anteprima dichiarata nell'HTML di una pagina, come URL assoluto. */
export function previewImageOf(html: string, pageUrl: string): string | null {
  const head = html.slice(0, 200_000);
  for (const key of ['og:image:secure_url', 'og:image', 'twitter:image', 'twitter:image:src']) {
    const k = key.replace(/[:]/g, '\\:');
    const patterns = [
      new RegExp(
        `<meta[^>]+(?:property|name)\\s*=\\s*["']${k}["'][^>]*content\\s*=\\s*["']([^"']+)["']`,
        'i',
      ),
      new RegExp(
        `<meta[^>]+content\\s*=\\s*["']([^"']+)["'][^>]*(?:property|name)\\s*=\\s*["']${k}["']`,
        'i',
      ),
    ];
    for (const re of patterns) {
      const m = re.exec(head);
      if (!m?.[1]) continue;
      try {
        const url = new URL(decodeEntities(m[1].trim()), pageUrl);
        if (url.protocol === 'http:' || url.protocol === 'https:') return url.href;
      } catch {
        // URL non valido: si prova il successivo
      }
    }
  }
  return null;
}

/** Scarica l'anteprima della pagina e crea la miniatura; null se non disponibile. */
export async function createFrameThumb(
  fetcher: Fetcher,
  pageUrl: string,
  thumbsDir: string,
): Promise<string | null> {
  const page = await fetcher(pageUrl, { accept: 'text/html', maxBytes: 2 * 1024 * 1024 });
  if (page.status >= 400) return null;
  const imageUrl = previewImageOf(page.body, page.url);
  if (!imageUrl) return null;
  const img = await fetcher(imageUrl, { accept: 'image/*', maxBytes: 10 * 1024 * 1024 });
  const bytes = img.bytes ?? Buffer.from(img.body);
  if (img.status >= 400 || !bytes.length) return null;
  const rel = `${PREFIX}${randomUUID()}.webp`;
  await mkdir(path.join(thumbsDir, PREFIX), { recursive: true });
  await writeImageThumb(bytes, path.join(thumbsDir, rel));
  return rel;
}

/** Elimina le miniature delle pagine web non più usate da nessuna slide. */
export async function releaseFrameThumbs(
  db: Tx,
  thumbsDir: string,
  paths: (string | null)[],
): Promise<void> {
  const own = [...new Set(paths.filter((p): p is string => !!p?.startsWith(PREFIX)))];
  if (!own.length) return;
  const used = new Set(
    db
      .select({ p: slides.thumbPath })
      .from(slides)
      .where(inArray(slides.thumbPath, own))
      .all()
      .map((r) => r.p),
  );
  await Promise.all(
    own.filter((p) => !used.has(p)).map((p) => removeQuietly(path.join(thumbsDir, p))),
  );
}

/**
 * Aggiorna in background la miniatura di una slide pagina web. Se nel frattempo la
 * slide è cambiata (altro URL o eliminata) il risultato viene scartato.
 */
export async function refreshFrameThumb(
  deps: {
    db: Db;
    fetcher: Fetcher;
    thumbsDir: string;
    log: { warn: (o: object, m: string) => void };
  },
  slideId: number,
  config: FrameConfig,
  onDone: () => void,
): Promise<void> {
  const { db, fetcher, thumbsDir, log } = deps;
  let rel: string | null = null;
  try {
    rel = await createFrameThumb(fetcher, config.url, thumbsDir);
  } catch (err) {
    log.warn(
      { err: (err as Error).message, url: config.url },
      'Miniatura della pagina non disponibile',
    );
  }
  const row = db.select().from(slides).where(eq(slides.id, slideId)).get();
  const stillSame = row?.type === 'frame' && (row.config as FrameConfig).url === config.url;
  if (!stillSame) {
    if (rel) await removeQuietly(path.join(thumbsDir, rel));
    return;
  }
  const old = row.thumbPath;
  if (rel === old) return;
  db.update(slides).set({ thumbPath: rel }).where(eq(slides.id, slideId)).run();
  await releaseFrameThumbs(db, thumbsDir, [old]);
  onDone();
}
