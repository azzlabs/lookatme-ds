import { CircleAlert, CircleCheck, Info, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export type Tone =
  'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'danger' | 'light' | 'dark';

const BADGE: Record<Tone, string> = {
  primary: 'bg-primary text-white',
  secondary: 'bg-secondary text-white',
  success: 'bg-success text-white',
  info: 'bg-info text-white',
  warning: 'bg-warning text-white',
  danger: 'bg-danger text-white',
  light: 'bg-gray-100 text-gray-800',
  dark: 'bg-dark text-white',
};

export function Badge({
  tone = 'primary',
  children,
  className,
}: {
  tone?: Tone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap',
        BADGE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

const ALERT: Record<'success' | 'info' | 'warning' | 'danger', { cls: string; icon: LucideIcon }> =
  {
    success: { cls: 'border-[#bff0de] bg-[#d2f4e8] text-[#0f6848]', icon: CircleCheck },
    info: { cls: 'border-[#c7ebf1] bg-[#d7f1f5] text-[#1c606a]', icon: Info },
    warning: { cls: 'border-[#fdebc6] bg-[#fdf3d8] text-[#806520]', icon: TriangleAlert },
    danger: { cls: 'border-[#f8ccc8] bg-[#fadbd8] text-[#78261f]', icon: CircleAlert },
  };

export function Alert({
  tone = 'info',
  children,
  className,
}: {
  tone?: keyof typeof ALERT;
  children: ReactNode;
  className?: string;
}) {
  const { cls, icon: Icon } = ALERT[tone];
  return (
    <div
      role={tone === 'danger' ? 'alert' : 'status'}
      className={cn('mb-4 flex gap-3 rounded-default border px-4 py-3', cls, className)}
    >
      <Icon className="mt-0.5 size-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  children,
  action,
}: {
  icon: LucideIcon;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center">
      <Icon className="mb-4 size-12 text-gray-300" aria-hidden />
      <p className="text-lg text-gray-800">{title}</p>
      {children && <div className="mt-1 max-w-md text-sm">{children}</div>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function PageHeading({ title, actions }: { title: string; actions?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
      <h1 className="m-0 text-[1.75rem] leading-tight font-normal text-gray-800">{title}</h1>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}
