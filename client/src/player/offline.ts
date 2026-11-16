import type { Manifest, WidgetDataEnvelope } from '@lookatme/shared';
import { storage } from '../lib/storage.js';

/**
 * Funzionamento senza rete (vedi specs/06-schermi-player.md#offline).
 * - Service Worker (solo HTTPS o localhost): pagina, script e media restano in cache.
 * - Sempre: ultimo manifest e ultimi dati dei widget in localStorage, così il player
 *   riparte con i contenuti anche se il server non risponde.
 */

const manifestKey = (screenKey: string) => `lam:manifest:${screenKey}`;
const widgetsKey = (screenKey: string) => `lam:widget-data:${screenKey}`;

export function registerServiceWorker(onControllerChange: () => void): void {
  if (!import.meta.env.PROD || !('serviceWorker' in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);
  navigator.serviceWorker.register('/player-sw.js', { scope: '/play/' }).catch(() => undefined);
}

/** Dice al Service Worker quali media servono ancora: gli altri si possono eliminare. */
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
