import { Maximize } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { t } from '../lib/i18n.js';

const IDLE_MS = 3000;

/**
 * Dedicated-screen behavior: cursor hidden after 3 s, "full screen" button
 * visible only when the mouse moves, screen always on (Wake Lock).
 */
export function PlayerChrome({ children }: { children: ReactNode }) {
  const [active, setActive] = useState(true);
  const [fullscreen, setFullscreen] = useState(!!document.fullscreenElement);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const wake = () => {
      setActive(true);
      clearTimeout(timer.current);
      timer.current = setTimeout(() => setActive(false), IDLE_MS);
    };
    wake();
    window.addEventListener('mousemove', wake);
    window.addEventListener('touchstart', wake);
    const onFs = () => setFullscreen(!!document.fullscreenElement);
    document.addEventListener('fullscreenchange', onFs);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener('mousemove', wake);
      window.removeEventListener('touchstart', wake);
      document.removeEventListener('fullscreenchange', onFs);
    };
  }, []);

  // Prevents standby; the lock must be requested again when the page becomes visible again.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          lock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // not supported or denied: the screen depends on the device settings
      }
    };
    void request();
    const onVisible = () => void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, []);

  return (
    <div style={{ cursor: active ? 'default' : 'none' }}>
      {children}
      {!fullscreen && (
        <button
          type="button"
          onClick={() => void document.documentElement.requestFullscreen?.().catch(() => undefined)}
          className="fixed right-6 bottom-6 z-50 flex items-center gap-2 rounded-full bg-black/70 px-5 py-3 text-white shadow-lg transition-opacity hover:bg-black/85"
          style={{ opacity: active ? 1 : 0, pointerEvents: active ? 'auto' : 'none' }}
        >
          <Maximize className="size-5" aria-hidden />
          {t('player.fullScreen')}
        </button>
      )}
    </div>
  );
}
