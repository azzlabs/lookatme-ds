import type { Transition } from '@lookatme/shared';

type Frames = Keyframe[] | null;

/**
 * Animazioni di ingresso e uscita per ogni transizione (solo transform e opacity,
 * così restano fluide anche su hardware modesto). `null` = l'elemento resta fermo.
 */
const TRANSITIONS: Record<
  Exclude<Transition, 'none' | 'flip'>,
  { enter: Frames; leave: Frames }
> = {
  fade: { enter: [{ opacity: 0 }, { opacity: 1 }], leave: null },
  'slide-left': {
    enter: [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }],
    leave: null,
  },
  'slide-right': {
    enter: [{ transform: 'translateX(-100%)' }, { transform: 'translateX(0)' }],
    leave: null,
  },
  'slide-up': {
    enter: [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
    leave: null,
  },
  'slide-down': {
    enter: [{ transform: 'translateY(-100%)' }, { transform: 'translateY(0)' }],
    leave: null,
  },
  'push-left': {
    enter: [{ transform: 'translateX(100%)' }, { transform: 'translateX(0)' }],
    leave: [{ transform: 'translateX(0)' }, { transform: 'translateX(-100%)' }],
  },
  'push-up': {
    enter: [{ transform: 'translateY(100%)' }, { transform: 'translateY(0)' }],
    leave: [{ transform: 'translateY(0)' }, { transform: 'translateY(-100%)' }],
  },
  'zoom-in': {
    enter: [
      { opacity: 0, transform: 'scale(0.6)' },
      { opacity: 1, transform: 'scale(1)' },
    ],
    leave: null,
  },
  'zoom-out': {
    enter: [{ opacity: 0 }, { opacity: 1 }],
    leave: [
      { opacity: 1, transform: 'scale(1)' },
      { opacity: 0, transform: 'scale(1.4)' },
    ],
  },
};

/** Esegue la transizione tra due elementi; si risolve quando è finita. */
export async function runTransition(
  type: Transition,
  enter: HTMLElement,
  leave: HTMLElement | null,
  durationMs: number,
  easing: string,
): Promise<void> {
  if (type === 'none' || durationMs <= 0 || typeof enter.animate !== 'function') return;

  if (type === 'flip') {
    // Prima metà: la vecchia ruota fino a sparire; seconda metà: entra la nuova.
    const half = durationMs / 2;
    enter.style.opacity = '0';
    if (leave) {
      await leave.animate(
        [
          { transform: 'perspective(2000px) rotateY(0)' },
          { transform: 'perspective(2000px) rotateY(90deg)', opacity: 1 },
        ],
        { duration: half, easing: 'ease-in', fill: 'forwards' },
      ).finished;
      leave.style.opacity = '0';
    }
    enter.style.opacity = '';
    await enter.animate(
      [
        { transform: 'perspective(2000px) rotateY(-90deg)' },
        { transform: 'perspective(2000px) rotateY(0)' },
      ],
      { duration: half, easing: 'ease-out' },
    ).finished;
    return;
  }

  const t = TRANSITIONS[type];
  const opts: KeyframeAnimationOptions = { duration: durationMs, easing, fill: 'both' };
  const animations: Animation[] = [];
  if (t.enter) animations.push(enter.animate(t.enter, opts));
  if (leave && t.leave) animations.push(leave.animate(t.leave, opts));
  await Promise.all(animations.map((a) => a.finished.catch(() => undefined)));
  // Le animazioni di ingresso non devono lasciare trasformazioni residue.
  for (const a of animations)
    if (a.effect && (a.effect as KeyframeEffect).target === enter) a.cancel();
}
