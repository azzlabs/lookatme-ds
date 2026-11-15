import { useEffect, useReducer, useRef } from 'react';
import {
  emptySelection,
  isSelected,
  pageSelectionState,
  selectedCount,
  selectionReducer,
  toBulkSelection,
} from './selection.js';

/**
 * Selezione multipla di una lista. Si azzera quando cambiano ricerca o filtri
 * (`filterKey`), resta valida cambiando pagina o ordinamento.
 */
export function useSelection(opts: {
  filterKey: string;
  filterParams: Record<string, string>;
  pageIds: readonly number[];
  total: number;
}) {
  const [state, dispatch] = useReducer(selectionReducer, emptySelection);

  const lastFilterKey = useRef(opts.filterKey);
  useEffect(() => {
    if (lastFilterKey.current !== opts.filterKey) {
      lastFilterKey.current = opts.filterKey;
      dispatch({ type: 'clear' });
    }
  }, [opts.filterKey]);

  const count = selectedCount(state, opts.total);
  const page = pageSelectionState(state, opts.pageIds);

  return {
    state,
    count,
    isAll: state.mode === 'all',
    pageState: page,
    /** Tutta la pagina selezionata ma non ancora "tutti i risultati". */
    canSelectAll: state.mode === 'ids' && page === 'all' && opts.total > opts.pageIds.length,
    isSelected: (id: number) => isSelected(state, id),
    toggle: (id: number, shift = false) =>
      dispatch({ type: 'toggle', id, shift, pageIds: opts.pageIds }),
    togglePage: () => dispatch({ type: 'togglePage', pageIds: opts.pageIds }),
    selectAll: () => dispatch({ type: 'selectAll' }),
    clear: () => dispatch({ type: 'clear' }),
    toBulk: () => toBulkSelection(state, opts.filterParams),
  };
}

export type Selection = ReturnType<typeof useSelection>;
