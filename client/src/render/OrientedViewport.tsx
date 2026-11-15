import { ORIENTATION_DEGREES, type Orientation } from '@lookatme/shared';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * Riempie la finestra ruotando il contenuto secondo l'orientamento dello schermo,
 * per i dispositivi montati in verticale che non possono ruotare l'immagine dal sistema.
 */
export function OrientedViewport({
  orientation,
  children,
}: {
  orientation: Orientation;
  children: ReactNode;
}) {
  const [size, setSize] = useState({ w: window.innerWidth, h: window.innerHeight });
  useEffect(() => {
    const onResize = () => setSize({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const deg = ORIENTATION_DEGREES[orientation];
  const sideways = deg === 90 || deg === 270;
  const w = sideways ? size.h : size.w;
  const h = sideways ? size.w : size.h;

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#000' }}>
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: '50%',
          width: w,
          height: h,
          transform: `translate(-50%, -50%) rotate(${deg}deg)`,
        }}
      >
        {children}
      </div>
    </div>
  );
}
