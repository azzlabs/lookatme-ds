import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Tela alla risoluzione di riferimento (es. 1920×1080) scalata per entrare nel
 * contenitore mantenendo le proporzioni, con bande ai lati se servono.
 * Usata da anteprime, editor e player: le slide vengono sempre disegnate in px di riferimento.
 */
export function ScaledStage({
  width,
  height,
  background = '#000000',
  className,
  children,
}: {
  width: number;
  height: number;
  background?: string;
  className?: string;
  children: ReactNode;
}) {
  const outer = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0);

  useLayoutEffect(() => {
    const el = outer.current;
    if (!el) return;
    const update = () => {
      // Dimensioni di layout, non quelle visive: se un antenato è ruotato (schermi in
      // verticale) getBoundingClientRect restituirebbe larghezza e altezza scambiate.
      setScale(Math.min(el.clientWidth / width, el.clientHeight / height));
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, [width, height]);

  return (
    <div
      ref={outer}
      className={className}
      style={{ position: 'relative', overflow: 'hidden', background: '#000' }}
    >
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width,
          height,
          background,
          overflow: 'hidden',
          transform: `translate(-50%, -50%) scale(${scale})`,
          visibility: scale ? 'visible' : 'hidden',
        }}
      >
        {children}
      </div>
    </div>
  );
}
