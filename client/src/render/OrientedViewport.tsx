import { ORIENTATION_DEGREES, type Orientation } from '@lookatme/shared';
import { useEffect, useState, type ReactNode } from 'react';

/**
 * Fills the window rotating the content according to the screen orientation,
 * for devices mounted vertically that can't rotate the image from the system.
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
