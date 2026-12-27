import type { Manifest } from '@lookatme/shared';

const done = new Set<string>();

/** To be called when the Service Worker takes control: the files must be downloaded again through it. */
export function resetPrefetch(): void {
  done.clear();
}

/**
 * Downloads in advance into the browser cache the media of all channels in the manifest
 * (including those scheduled later), so a channel switch works even without a network.
 * Files have immutable URLs: each one is downloaded only once per session.
 * With the Service Worker active the files also end up in its cache (offline after a restart).
 */
export async function prefetchMedia(manifest: Manifest): Promise<void> {
  const media = Object.values(manifest.media).filter((m) => !done.has(m.url));
  // Images first (light), then videos one at a time.
  for (const m of media.filter((x) => x.kind === 'image')) {
    done.add(m.url);
    const img = new Image();
    img.decoding = 'async';
    img.src = m.url;
  }
  for (const m of media.filter((x) => x.kind === 'video')) {
    done.add(m.url);
    try {
      const res = await fetch(m.url, { priority: 'low' } as RequestInit);
      await res.blob();
    } catch {
      done.delete(m.url); // will be retried at the next manifest
    }
  }
}
