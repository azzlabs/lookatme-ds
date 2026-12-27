import type { Manifest, WidgetDataEnvelope } from '@lookatme/shared';
import { storage } from '../lib/storage.js';

/**
 * Operation without a network (see specs/06-screens-player.md#offline).
 * - Service Worker (HTTPS or localhost only): page, scripts and media stay cached.
 * - Always: last manifest and latest widget data in localStorage, so the player
 *   starts again with the content even if the server doesn't answer.
 */

const manifestKey = (screenKey: string) => `lam:manifest:${screenKey}`;
const widgetsKey = (screenKey: string) => `lam:widget-data:${screenKey}`;

export function registerServiceWorker(onControllerChange: () => void): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  navigator.serviceWorker.register('/player-sw.js', { scope: '/play/' }).catch(() => undefined);
}

/** Tells the Service Worker which media are still needed: the others can be deleted. */
export function keepOnlyMedia(manifest: Manifest): void {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker?.controller : null;
  if (!sw) return;
  const urls = Object.values(manifest.media).map((m) => new URL(m.url, location.origin).pathname);
  if (urls.length) sw.postMessage({ type: 'keep-media', urls });
}

export function saveManifest(screenKey: string, manifest: Manifest): void {
  storage.set(manifestKey(screenKey), JSON.stringify(manifest));
}

export function loadManifest(screenKey: string): Manifest | null {
  try {
    return JSON.parse(storage.get(manifestKey(screenKey)) ?? 'null') as Manifest | null;
  } catch {
    return null;
  }
}

export function forgetScreen(screenKey: string): void {
  storage.remove(manifestKey(screenKey));
  storage.remove(widgetsKey(screenKey));
}

export function saveWidgetData(screenKey: string, data: Record<string, WidgetDataEnvelope>): void {
  storage.set(widgetsKey(screenKey), JSON.stringify(data));
}

export function loadWidgetData(screenKey: string): Record<string, WidgetDataEnvelope> {
  try {
    return (JSON.parse(storage.get(widgetsKey(screenKey)) ?? '{}') ?? {}) as Record<
      string,
      WidgetDataEnvelope
    >;
  } catch {
    return {};
  }
}
