import { DEFAULT_PAGE_SIZE, PAGE_SIZES } from '@lookatme/shared';

/** Stato di una lista, serializzato nella query string dell'URL. */
export interface ListState {
  page: number;
  pageSize: number;
  q: string;
  sort: string;
  order: 'asc' | 'desc';
  /** Filtri: valori multipli come array (in URL separati da virgola). */
  filters: Record<string, string[]>;
}

export interface ListDefaults {
  sort: string;
  order: 'asc' | 'desc';
  pageSize?: number;
  /** Nomi dei filtri ammessi da questa lista. */
  filterKeys: readonly string[];
}

const isPageSize = (n: number) => (PAGE_SIZES as readonly number[]).includes(n);

export function parseListState(params: URLSearchParams, d: ListDefaults): ListState {
  const page = Number(params.get('page'));
  const pageSize = Number(params.get('pageSize'));
  const order = params.get('order');
  const filters: Record<string, string[]> = {};
  for (const key of d.filterKeys) {
    const raw = params.get(key);
    if (raw) filters[key] = raw.split(',').filter(Boolean);
  }
  return {
    page: Number.isInteger(page) && page > 0 ? page : 1,
    pageSize: isPageSize(pageSize) ? pageSize : (d.pageSize ?? DEFAULT_PAGE_SIZE),
    q: params.get('q') ?? '',
    sort: params.get('sort') ?? d.sort,
    order: order === 'asc' || order === 'desc' ? order : d.order,
    filters,
  };
}

/** Parametri per l'URL: omette i valori di default per tenere l'URL pulito. */
export function serializeListState(s: ListState, d: ListDefaults): URLSearchParams {
  const p = new URLSearchParams();
  if (s.q.trim()) p.set('q', s.q.trim());
  for (const [key, values] of Object.entries(s.filters)) {
    if (values.length) p.set(key, values.join(','));
  }
  if (s.sort !== d.sort || s.order !== d.order) {
    p.set('sort', s.sort);
    p.set('order', s.order);
  }
  if (s.pageSize !== (d.pageSize ?? DEFAULT_PAGE_SIZE)) p.set('pageSize', String(s.pageSize));
  if (s.page > 1) p.set('page', String(s.page));
  return p;
}

/** Parametri dei soli filtri (ricerca inclusa): usati per le selezioni bulk "tutti i risultati". */
export function filterParams(s: ListState): Record<string, string> {
  const out: Record<string, string> = {};
  if (s.q.trim()) out.q = s.q.trim();
  for (const [key, values] of Object.entries(s.filters)) {
    if (values.length) out[key] = values.join(',');
  }
  return out;
}

/** Query string completa per l'API (pagina, ordinamento e filtri sempre espliciti). */
export function apiQueryString(s: ListState): string {
  const p = new URLSearchParams(filterParams(s));
  p.set('page', String(s.page));
  p.set('pageSize', String(s.pageSize));
  p.set('sort', s.sort);
  p.set('order', s.order);
  return p.toString();
}

/** Chiave che cambia quando cambiano ricerca o filtri (non pagina/ordinamento). */
export function filterKey(s: ListState): string {
  return JSON.stringify(filterParams(s));
}

/** Ciclo dell'ordinamento sul click di una colonna: asc → desc → default. */
export function nextSort(
  s: Pick<ListState, 'sort' | 'order'>,
  column: string,
  d: Pick<ListDefaults, 'sort' | 'order'>,
): { sort: string; order: 'asc' | 'desc' } {
  if (s.sort !== column) return { sort: column, order: 'asc' };
  if (s.order === 'asc') return { sort: column, order: 'desc' };
  return { sort: d.sort, order: d.order };
}
