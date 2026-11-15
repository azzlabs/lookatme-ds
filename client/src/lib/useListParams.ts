import { useCallback, useMemo } from 'react';
import { useSearchParams } from 'react-router';
import {
  apiQueryString,
  filterKey,
  filterParams,
  nextSort,
  parseListState,
  serializeListState,
  type ListDefaults,
  type ListState,
} from './listParams.js';
import { storage } from './storage.js';

/**
 * Stato di una lista (ricerca, filtri, ordinamento, pagina) sincronizzato con l'URL.
 * La dimensione della pagina scelta viene ricordata per lista in localStorage.
 */
export function useListParams(listKey: string, defaults: ListDefaults) {
  const [params, setParams] = useSearchParams();
  const storageKey = `lam:pageSize:${listKey}`;

  // I default arrivano spesso come oggetto letterale: si confrontano per valore.
  const defaultsKey = JSON.stringify(defaults);
  const d = useMemo<ListDefaults>(() => {
    const base = JSON.parse(defaultsKey) as ListDefaults;
    const remembered = Number(storage.get(storageKey));
    return remembered ? { ...base, pageSize: remembered } : base;
  }, [storageKey, defaultsKey]);

  const state = useMemo(() => parseListState(params, d), [params, d]);

  const update = useCallback(
    (patch: Partial<ListState>, { resetPage = true } = {}) => {
      const next = { ...state, ...patch };
      if (resetPage && patch.page === undefined) next.page = 1;
      setParams(serializeListState(next, d), { replace: true });
    },
    [state, d, setParams],
  );

  return {
    state,
    apiQuery: apiQueryString(state),
    filterKey: filterKey(state),
    filterParams: filterParams(state),
    hasFilters: Object.keys(filterParams(state)).length > 0,
    setQ: (q: string) => update({ q }),
    setFilter: (key: string, values: string[]) =>
      update({ filters: { ...state.filters, [key]: values } }),
    clearFilters: () => update({ q: '', filters: {} }),
    setPage: (page: number) => update({ page }, { resetPage: false }),
    setPageSize: (pageSize: number) => {
      storage.set(storageKey, String(pageSize));
      update({ pageSize });
    },
    toggleSort: (column: string) => update(nextSort(state, column, d), { resetPage: false }),
    setSort: (sort: string, order: 'asc' | 'desc') => update({ sort, order }, { resetPage: false }),
  };
}

export type ListParams = ReturnType<typeof useListParams>;
