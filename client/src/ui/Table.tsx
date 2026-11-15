import { ArrowDown, ArrowUp, ArrowUpDown } from 'lucide-react';
import type { HTMLAttributes, ReactNode, TdHTMLAttributes, ThHTMLAttributes } from 'react';
import { cn } from '../lib/cn.js';

export function Table({ className, ...rest }: HTMLAttributes<HTMLTableElement>) {
  return (
    <div className="overflow-x-auto">
      <table className={cn('w-full border-collapse text-left', className)} {...rest} />
    </div>
  );
}

export function THead({ children }: { children: ReactNode }) {
  return (
    <thead>
      <tr>{children}</tr>
    </thead>
  );
}

export function TH({ className, ...rest }: ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      scope="col"
      className={cn(
        'border-b-2 border-border px-3 py-3 align-bottom font-bold whitespace-nowrap text-gray-800',
        className,
      )}
      {...rest}
    />
  );
}

/** Intestazione ordinabile: indica l'ordinamento corrente e lo cambia al click. */
export function SortableTH({
  column,
  sort,
  order,
  onSort,
  children,
  className,
}: {
  column: string;
  sort: string;
  order: 'asc' | 'desc';
  onSort: (column: string) => void;
  children: ReactNode;
  className?: string;
}) {
  const active = sort === column;
  const Icon = !active ? ArrowUpDown : order === 'asc' ? ArrowUp : ArrowDown;
  return (
    <TH
      className={className}
      aria-sort={active ? (order === 'asc' ? 'ascending' : 'descending') : 'none'}
    >
      <button
        type="button"
        onClick={() => onSort(column)}
        className="inline-flex items-center gap-1 font-bold hover:text-primary focus-visible:outline-none focus-visible:underline"
      >
        {children}
        <Icon className={cn('size-3.5', active ? 'text-primary' : 'text-gray-400')} aria-hidden />
      </button>
    </TH>
  );
}

export function TR({
  className,
  selected,
  ...rest
}: HTMLAttributes<HTMLTableRowElement> & { selected?: boolean }) {
  return (
    <tr
      className={cn(
        'border-b border-border transition-colors hover:bg-black/[0.03]',
        selected && 'bg-primary/5',
        className,
      )}
      {...rest}
    />
  );
}

export function TD({ className, ...rest }: TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn('px-3 py-3 align-middle', className)} {...rest} />;
}
