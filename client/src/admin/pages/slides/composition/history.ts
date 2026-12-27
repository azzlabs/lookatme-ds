/**
 * Undo/redo of the editor document (see specs/09-composition-editor.md#state-and-saving).
 * - The last HISTORY_LIMIT versions.
 * - A gesture (drag) is a single step: `begin` records the starting version,
 *   `transient` changes create no steps, `end` records the step if something changed.
 * - Close-together changes with the same `mergeKey` (e.g. typing in a field) are merged.
 */

export const HISTORY_LIMIT = 100;
const MERGE_WINDOW_MS = 1000;

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
  /** Version at the start of the gesture in progress. */
  gestureBase: T | null;
  lastMerge: { key: string; at: number } | null;
}

export type HistoryAction<T> =
  | { type: 'set'; update: (doc: T) => T; mergeKey?: string; transient?: boolean; at?: number }
  | { type: 'begin' }
  | { type: 'end' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; doc: T };

export const initHistory = <T>(doc: T): History<T> => ({
  past: [],
  present: doc,
  future: [],
  gestureBase: null,
  lastMerge: null,
});

const push = <T>(past: T[], doc: T) => [...past, doc].slice(-HISTORY_LIMIT);

export function historyReducer<T>(h: History<T>, a: HistoryAction<T>): History<T> {
  switch (a.type) {
    case 'set': {
      const next = a.update(h.present);
      if (next === h.present) return h;
      if (a.transient || h.gestureBase !== null) return { ...h, present: next };
      const at = a.at ?? Date.now();
      const merge =
        a.mergeKey && h.lastMerge?.key === a.mergeKey && at - h.lastMerge.at < MERGE_WINDOW_MS;
      return {
        past: merge ? h.past : push(h.past, h.present),
        present: next,
        future: [],
        gestureBase: null,
        lastMerge: a.mergeKey ? { key: a.mergeKey, at } : null,
      };
    }
    case 'begin':
      return { ...h, gestureBase: h.present, lastMerge: null };
    case 'end': {
      const base = h.gestureBase;
      if (base === null) return h;
      if (base === h.present) return { ...h, gestureBase: null };
      return { ...h, past: push(h.past, base), future: [], gestureBase: null };
    }
    case 'undo': {
      if (!h.past.length || h.gestureBase !== null) return h;
      return {
        past: h.past.slice(0, -1),
        present: h.past[h.past.length - 1]!,
        future: [h.present, ...h.future],
        gestureBase: null,
        lastMerge: null,
      };
    }
    case 'redo': {
      if (!h.future.length || h.gestureBase !== null) return h;
      return {
        past: push(h.past, h.present),
        present: h.future[0]!,
        future: h.future.slice(1),
        gestureBase: null,
        lastMerge: null,
      };
    }
    case 'reset':
      return initHistory(a.doc);
  }
}
