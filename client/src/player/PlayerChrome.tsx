import { Maximize } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const IDLE_MS = 3000;

/**
 * Comportamento da schermo dedicato: cursore nascosto dopo 3 s, bottone "schermo intero"
 * visibile solo quando si muove il mouse, schermo sempre acceso (Wake Lock).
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

  // Impedisce lo standby; il blocco va richiesto di nuovo quando la pagina torna visibile.
  useEffect(() => {
    let lock: WakeLockSentinel | null = null;
    const request = async () => {
      try {
        if ('wakeLock' in navigator && document.visibilityState === 'visible') {
          lock = await navigator.wakeLock.request('screen');
        }
      } catch {
        // non supportato o negato: lo schermo dipende dalle impostazioni del dispositivo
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
          Schermo intero
        </button>
      )}
    </div>
  );
}
