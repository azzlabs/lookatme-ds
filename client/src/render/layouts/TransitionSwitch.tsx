import type { Transition } from '@lookatme/shared';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { runTransition } from '../transitions.js';

/**
 * Shows `children`; when `id` changes, the previous content stays for the duration
 * of the transition to the new one (grid pages, rotating cells).
 */
export function TransitionSwitch({
  id,
  transition,
  durationMs,
  children,
}: {
  id: string;
  transition: Transition;
  durationMs: number;
  children: ReactNode;
}) {
  const [current, setCurrent] = useState<{ id: string; node: ReactNode }>({ id, node: children });
  const [previous, setPrevious] = useState<{ id: string; node: ReactNode } | null>(null);
  if (id !== current.id) {
    setPrevious(current);
    setCurrent({ id, node: children });
  }
  const enterRef = useRef<HTMLDivElement>(null);
  const leaveRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (!previous || !enterRef.current) return;
    let cancelled = false;
    void runTransition(
      transition,
      enterRef.current,
      leaveRef.current,
      durationMs,
      'ease-in-out',
    ).then(() => {
      if (!cancelled) setPrevious(null);
    });
    return () => {
      cancelled = true;
    };
    // The transition starts only when the content changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current.id]);

  const layer = { position: 'absolute', inset: 0, overflow: 'hidden' } as const;
  return (
    <div style={layer}>
      {previous && (
        <div key={previous.id} ref={leaveRef} style={{ ...layer, zIndex: 1 }}>
          {previous.node}
        </div>
      )}
      <div key={current.id} ref={enterRef} style={{ ...layer, zIndex: 2 }}>
        {id === current.id ? children : current.node}
      </div>
    </div>
  );
}
