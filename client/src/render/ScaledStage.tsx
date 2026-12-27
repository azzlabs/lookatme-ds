import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

/**
 * Canvas at the reference resolution (e.g. 1920×1080) scaled to fit the
 * container keeping the aspect ratio, with bars at the sides if needed.
 * Used by previews, editor and player: slides are always drawn in reference px.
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
      // Layout dimensions, not visual ones: if an ancestor is rotated (portrait
      // screens) getBoundingClientRect would return width and height swapped.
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
