import { PAGE_SIZES } from '@lookatme/shared';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  FilterX,
  Search,
  X,
} from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { formatNumber } from '../lib/format.js';
import type { ListParams } from '../lib/useListParams.js';
import type { Selection } from '../lib/useSelection.js';
import { Button } from './Button.js';
import { Card } from './Card.js';
import { Dropdown } from './Dropdown.js';
import { Checkbox, Select } from './Form.js';
import { Spinner } from './Spinner.js';

/**
 * Contenitore standard di ogni lista (vedi specs/05-dashboard-ui.md#liste):
 * barra di ricerca e filtri, chip dei filtri attivi, barra delle azioni bulk,
 * contenuto e paginazione.
 */
export function DataList({
  toolbar,
  chips,
  bulkBar,
  children,
  footer,
  loading,
}: {
  toolbar: ReactNode;
  chips?: ReactNode;
  bulkBar?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  loading?: boolean;
}) {
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 border-b border-border px-5 py-3">
        {toolbar}
      </div>
      {chips}
      {bulkBar}
      <div className={cn('relative', loading && 'opacity-60 transition-opacity')}>
        {children}
        {loading && (
          <div className="absolute inset-0 flex items-start justify-center pt-10">
            <Spinner />
          </div>
        )}
      </div>
      {footer && <div className="border-t border-border px-5 py-3">{footer}</div>}
    </Card>
  );
}

/** Campo di ricerca con ritardo di 300 ms. */
export function SearchInput({
  value,
  onChange,
  placeholder = 'Cerca…',
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
}) {
  const [text, setText] = useState(value);
  const [lastValue, setLastValue] = useState(value);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  // Allinea il campo quando il valore cambia dall'esterno (es. "Azzera filtri").
  if (value !== lastValue) {
    setLastValue(value);
    setText(value);
  }

  useEffect(() => () => clearTimeout(timer.current), []);

  const handleChange = (next: string) => {
    setText(next);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => onChange(next), 300);
  };

  return (
    <div className="relative w-full sm:w-64">
      <Search
        className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-gray-400"
        aria-hidden
      />
      <input
        type="search"
        value={text}
        onChange={(e) => handleChange(e.target.value)}
        placeholder={placeholder}
        aria-label={placeholder}
        className="block w-full rounded-default border border-gray-400 bg-gray-100 py-1.5 pr-3 pl-9 text-sm text-gray-700 focus:border-focus focus:bg-white focus:outline-none focus:ring-[0.2rem] focus:ring-primary/25"
      />
    </div>
  );
}

export interface FilterOption {
  value: string;
  label: string;
}

/** Filtro a scelta multipla in un menu a tendina. */
export function FilterMenu({
  label,
  options,
  values,
  onChange,
  single,
}: {
  label: string;
  options: FilterOption[];
  values: string[];
  onChange: (values: string[]) => void;
  /** Una sola scelta (es. attivo/disattivo). */
  single?: boolean;
}) {
  const toggle = (v: string) =>
    onChange(
      single
        ? values.includes(v)
          ? []
          : [v]
        : values.includes(v)
          ? values.filter((x) => x !== v)
          : [...values, v],
    );
  return (
    <Dropdown
      align="left"
      trigger={(props) => (
        <button
          type="button"
          {...props}
          className={cn(
            'inline-flex items-center gap-1 rounded-default border px-3 py-1.5 text-sm transition-colors',
            values.length
              ? 'border-primary bg-primary/10 text-primary'
              : 'border-gray-400 bg-white text-gray-700 hover:bg-gray-100',
          )}
        >
          {label}
          {values.length > 0 && <span className="font-bold">({values.length})</span>}
          <ChevronDown className="size-3.5" aria-hidden />
        </button>
      )}
    >
      {options.map((o) => (
        <label
          key={o.value}
          className="flex cursor-pointer items-center gap-2 px-4 py-1.5 whitespace-nowrap hover:bg-gray-100"
        >
          <input
            type={single ? 'radio' : 'checkbox'}
            checked={values.includes(o.value)}
            onChange={() => toggle(o.value)}
            onClick={() => single && values.includes(o.value) && onChange([])}
            className="accent-primary"
          />
          <span className="text-gray-900">{o.label}</span>
        </label>
      ))}
    </Dropdown>
  );
}

export interface ActiveChip {
  key: string;
  label: string;
  onRemove: () => void;
}

/** Chip dei filtri attivi con "Azzera filtri". */
export function FilterChips({
  chips,
  onClearAll,
}: {
  chips: ActiveChip[];
  onClearAll: () => void;
}) {
  if (!chips.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-border bg-gray-100 px-5 py-2 text-sm">
      <span className="text-gray-500">Filtri attivi:</span>
      {chips.map((c) => (
        <span
          key={c.key}
          className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-white py-0.5 pr-1 pl-3 text-primary"
        >
          {c.label}
          <button
            type="button"
            onClick={c.onRemove}
            aria-label={`Rimuovi filtro ${c.label}`}
            className="rounded-full p-0.5 hover:bg-primary/10"
          >
            <X className="size-3.5" aria-hidden />
          </button>
        </span>
      ))}
      <Button variant="link" size="sm" icon={FilterX} onClick={onClearAll}>
        Azzera filtri
      </Button>
    </div>
  );
}

/** Chip di filtri dai parametri della lista: ricerca + filtri con le loro etichette. */
export function chipsFromParams(
  list: ListParams,
  labels: Record<string, { name: string; options?: FilterOption[] }>,
): ActiveChip[] {
  const chips: ActiveChip[] = [];
  if (list.state.q)
    chips.push({ key: 'q', label: `Ricerca: "${list.state.q}"`, onRemove: () => list.setQ('') });
  for (const [key, values] of Object.entries(list.state.filters)) {
    if (!values.length) continue;
    const meta = labels[key];
    const text = values
      .map((v) => meta?.options?.find((o) => o.value === v)?.label ?? v)
      .join(', ');
    chips.push({
      key,
      label: `${meta?.name ?? key}: ${text}`,
      onRemove: () => list.setFilter(key, []),
    });
  }
  return chips;
}

/** Casella di intestazione: seleziona/deseleziona la pagina. */
export function SelectPageCheckbox({ selection }: { selection: Selection }) {
  return (
    <Checkbox
      aria-label="Seleziona tutta la pagina"
      checked={selection.pageState === 'all'}
      indeterminate={selection.pageState === 'some'}
      onChange={selection.togglePage}
    />
  );
}

export function SelectRowCheckbox({
  selection,
  id,
  label,
}: {
  selection: Selection;
  id: number;
  label: string;
}) {
  return (
    <Checkbox
      aria-label={`Seleziona ${label}`}
      checked={selection.isSelected(id)}
      onChange={() => undefined}
      onClick={(e) => selection.toggle(id, e.shiftKey)}
    />
  );
}

/** Barra visibile quando ci sono elementi selezionati. */
export function BulkActionBar({
  selection,
  total,
  noun,
  feminine,
  children,
}: {
  selection: Selection;
  total: number;
  /** Es. ["utente", "utenti"]. */
  noun: [string, string];
  /** Nome femminile (slide): "selezionate", "tutte le". */
  feminine?: boolean;
  children: ReactNode;
}) {
  if (selection.count === 0) return null;
  const n = (count: number) => `${formatNumber(count)} ${count === 1 ? noun[0] : noun[1]}`;
  const sel = (count: number) =>
    feminine
      ? count === 1
        ? 'selezionata'
        : 'selezionate'
      : count === 1
        ? 'selezionato'
        : 'selezionati';
  const all = feminine ? 'Tutte le' : 'Tutti i';
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-b border-primary/20 bg-primary/10 px-5 py-2 text-sm text-gray-800">
      <span className="font-bold">
        {selection.isAll
          ? `${all} ${n(selection.count)} ${sel(selection.count)}`
          : `${n(selection.count)} ${sel(selection.count)}`}
      </span>
      {selection.canSelectAll && (
        <Button variant="link" size="sm" className="px-0" onClick={selection.selectAll}>
          Seleziona {all.toLowerCase()} {n(total)}
        </Button>
      )}
      <div className="flex flex-wrap items-center gap-2">{children}</div>
      <Button variant="link" size="sm" icon={X} className="ml-auto" onClick={selection.clear}>
        Annulla selezione
      </Button>
    </div>
  );
}

/** Paginazione con scelta della dimensione di pagina. */
export function Pagination({
  page,
  pageSize,
  total,
  onPage,
  onPageSize,
}: {
  page: number;
  pageSize: number;
  total: number;
  onPage: (p: number) => void;
  onPageSize: (s: number) => void;
}) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const from = total === 0 ? 0 : (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);

  const window = 2;
  const numbers: (number | '…')[] = [];
  for (let p = 1; p <= pages; p++) {
    if (p === 1 || p === pages || Math.abs(p - page) <= window) numbers.push(p);
    else if (numbers.at(-1) !== '…') numbers.push('…');
  }

  const btn = (label: ReactNode, target: number, aria: string, active = false) => (
    <button
      type="button"
      onClick={() => onPage(target)}
      disabled={target < 1 || target > pages || active}
      aria-label={aria}
      aria-current={active ? 'page' : undefined}
      className={cn(
        '-ml-px flex h-8 min-w-8 items-center justify-center border border-border px-2 text-sm first:ml-0 first:rounded-l-default last:rounded-r-default',
        active
          ? 'z-10 border-primary bg-primary text-white'
          : 'bg-white text-primary hover:bg-gray-200',
        'disabled:cursor-default',
        !active && 'disabled:text-gray-400 disabled:hover:bg-white',
      )}
    >
      {label}
    </button>
  );

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
      <label className="flex items-center gap-2">
        Mostra
        <Select
          value={pageSize}
          onChange={(e) => onPageSize(Number(e.target.value))}
          className="w-auto py-1 text-sm"
        >
          {PAGE_SIZES.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </Select>
        per pagina
      </label>
      <span>
        {formatNumber(from)}–{formatNumber(to)} di {formatNumber(total)}
      </span>
      {pages > 1 && (
        <nav aria-label="Paginazione" className="flex">
          {btn(<ChevronsLeft className="size-4" />, 1, 'Prima pagina')}
          {btn(<ChevronLeft className="size-4" />, page - 1, 'Pagina precedente')}
          {numbers.map((p, i) =>
            p === '…' ? (
              <span
                key={`gap-${i}`}
                className="-ml-px flex h-8 min-w-8 items-center justify-center border border-border bg-white px-2 text-gray-400"
              >
                …
              </span>
            ) : (
              <span key={p} className="contents">
                {btn(p, p, `Pagina ${p}`, p === page)}
              </span>
            ),
          )}
          {btn(<ChevronRight className="size-4" />, page + 1, 'Pagina successiva')}
          {btn(<ChevronsRight className="size-4" />, pages, 'Ultima pagina')}
        </nav>
      )}
    </div>
  );
}
