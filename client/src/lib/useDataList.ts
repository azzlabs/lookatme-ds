import type { ListResponse } from '@lookatme/shared';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { apiFetch } from './api.js';
import type { ListDefaults } from './listParams.js';
import { useListParams } from './useListParams.js';
import { useSelection } from './useSelection.js';

/**
 * Standard list: state in the URL, API query keeping the previous page
 * while loading, selection for bulk actions.
 * The query key starts with `entity`, so `data:changed` invalidates it.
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
    /** Background refetch (not on first load). */
    refreshing: query.isFetching && !query.isPending,
  };
}
