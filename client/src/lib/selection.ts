import type { BulkSelection } from '@lookatme/shared';

/**
 * Selezione di una lista per le azioni bulk.
 * - `ids`: elementi spuntati a mano (anche su più pagine);
 * - `all`: tutti i risultati dei filtri correnti, tranne `excluded`.
 */
export type SelectionState =
  | { mode: 'ids'; ids: ReadonlySet<number>; anchor: number | null }
  | { mode: 'all'; excluded: ReadonlySet<number>; anchor: number | null };

export const emptySelection: SelectionState = { mode: 'ids', ids: new Set(), anchor: null };

export type SelectionAction =
  | { type: 'toggle'; id: number; shift?: boolean; pageIds: readonly number[] }
  | { type: 'togglePage'; pageIds: readonly number[] }
  | { type: 'selectAll' }
  | { type: 'clear' };

export function isSelected(s: SelectionState, id: number): boolean {
  return s.mode === 'all' ? !s.excluded.has(id) : s.ids.has(id);
}

export function selectedCount(s: SelectionState, total: number): number {
  return s.mode === 'all' ? Math.max(0, total - s.excluded.size) : s.ids.size;
}

export function pageSelectionState(
  s: SelectionState,
  pageIds: readonly number[],
): 'none' | 'some' | 'all' {
  const n = pageIds.filter((id) => isSelected(s, id)).length;
  return n === 0 ? 'none' : n === pageIds.length ? 'all' : 'some';
}

function setMany(s: SelectionState, ids: readonly number[], selected: boolean): SelectionState {
  if (s.mode === 'all') {
    const excluded = new Set(s.excluded);
    for (const id of ids) {
      if (selected) excluded.delete(id);
      else excluded.add(id);
    }
    return { ...s, excluded };
  }
  const next = new Set(s.ids);
  for (const id of ids) {
    if (selected) next.add(id);
    else next.delete(id);
  }
  return { ...s, ids: next };
}

export function selectionReducer(s: SelectionState, a: SelectionAction): SelectionState {
  switch (a.type) {
    case 'toggle': {
      const target = !isSelected(s, a.id);
      // Shift+click: applica lo stesso stato a tutto l'intervallo dall'ultimo click.
      if (a.shift && s.anchor !== null) {
        const from = a.pageIds.indexOf(s.anchor);
        const to = a.pageIds.indexOf(a.id);
        if (from !== -1 && to !== -1) {
          const range = a.pageIds.slice(Math.min(from, to), Math.max(from, to) + 1);
          return { ...setMany(s, range, target), anchor: a.id };
        }
      }
      return { ...setMany(s, [a.id], target), anchor: a.id };
    }
    case 'togglePage': {
      const allSelected = pageSelectionState(s, a.pageIds) === 'all';
      return setMany(s, a.pageIds, !allSelected);
    }
    case 'selectAll':
      return { mode: 'all', excluded: new Set(), anchor: s.anchor };
    case 'clear':
      return emptySelection;
  }
}

/** Selezione nel formato dell'API bulk. */
export function toBulkSelection(s: SelectionState, filter: Record<string, string>): BulkSelection {
  return s.mode === 'all' ? { filter, excludeIds: [...s.excluded] } : { ids: [...s.ids] };
}
