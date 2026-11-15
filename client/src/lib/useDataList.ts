import type { ListResponse } from '@lookatme/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './api.js';
import type { ListDefaults } from './listParams.js';
import { useListParams } from './useListParams.js';
import { useSelection } from './useSelection.js';

/**
 * Lista standard: stato nell'URL, query all'API con la pagina precedente mantenuta
 * durante il caricamento, selezione per le azioni bulk.
 * La chiave della query inizia con `entity`, così `data:changed` la invalida.
 */
export function useDataList<T extends { id: number }>(
  entity: string,
  endpoint: string,
  defaults: ListDefaults,
  { listKey = entity, extraQuery = '' }: { listKey?: string; extraQuery?: string } = {},
) {
  const list = useListParams(listKey, defaults);
  const qs = extraQuery ? `${list.apiQuery}&${extraQuery}` : list.apiQuery;
  const query = useQuery({
    queryKey: [entity, 'list', qs],
    queryFn: () => apiFetch<ListResponse<T>>(`${endpoint}?${qs}`),
    placeholderData: keepPreviousData,
  });
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const selection = useSelection({
    filterKey: list.filterKey,
    filterParams: list.filterParams,
    pageIds: items.map((i) => i.id),
    total,
  });
  return {
    list,
    query,
    items,
    total,
    selection,
    /** Ricaricamento in background (non al primo caricamento). */
    refreshing: query.isFetching && !query.isPending,
  };
}
