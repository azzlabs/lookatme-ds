import type { LucideIcon } from 'lucide-react';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';

/**
 * Dropdown menu. `trigger` receives the props to apply to the button that opens it.
 */
export function Dropdown({
  trigger,
  children,
  align = 'right',
  className,
}: {
  trigger: (props: {
    onClick: () => void;
    'aria-expanded': boolean;
    'aria-haspopup': 'menu';
    'aria-controls': string;
  }) => ReactNode;
  children: ReactNode | ((close: () => void) => ReactNode);
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const id = useId();
  const close = () => setOpen(false);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={ref} className="relative inline-block">
      {trigger({
        onClick: () => setOpen((o) => !o),
        'aria-expanded': open,
        'aria-haspopup': 'menu',
        'aria-controls': id,
      })}
      {open && (
        <div
          id={id}
          role="menu"
          className={cn(
            'absolute z-30 mt-1 min-w-48 rounded-default border border-border bg-white py-2 text-base shadow-card',
            align === 'right' ? 'right-0' : 'left-0',
            className,
          )}
        >
          {typeof children === 'function' ? children(close) : children}
        </div>
      )}
    </div>
  );
}

export function DropdownItem({
  icon: Icon,
  children,
  onClick,
  danger,
  disabled,
}: {
  icon?: LucideIcon;
  children: ReactNode;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 px-6 py-1 text-left whitespace-nowrap hover:bg-gray-100 focus-visible:bg-gray-100 focus-visible:outline-none disabled:opacity-50',
        danger ? 'text-danger' : 'text-gray-900',
      )}
    >
      {Icon && (
        <Icon className={cn('size-4', danger ? 'text-danger' : 'text-gray-400')} aria-hidden />
      )}
      {children}
    </button>
  );
}

export function DropdownHeader({ children }: { children: ReactNode }) {
  return (
    <div className="px-6 py-2 text-[.65rem] font-extrabold text-gray-500 uppercase">{children}</div>
  );
}

export function DropdownDivider() {
  return <div className="my-2 border-t border-gray-200" />;
}
