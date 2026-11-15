import type { LucideIcon } from 'lucide-react';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from '../lib/cn.js';

export function Card({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'mb-6 min-w-0 rounded-default border border-border bg-white shadow-card',
        className,
      )}
      {...rest}
    />
  );
}

export function CardHeader({
  title,
  actions,
  className,
}: {
  title: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        'flex min-h-12 items-center justify-between gap-3 rounded-t-default border-b border-border bg-gray-100 px-5 py-3',
        className,
      )}
    >
      <h6 className="m-0 font-bold text-primary">{title}</h6>
      {actions && <div className="flex items-center gap-2">{actions}</div>}
    </div>
  );
}

export function CardBody({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('p-5', className)} {...rest} />;
}

export function CardFooter({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn('rounded-b-default border-t border-border bg-gray-100 px-5 py-3', className)}
      {...rest}
    />
  );
}

type StatColor = 'primary' | 'success' | 'info' | 'warning' | 'danger';

const STAT_COLORS: Record<StatColor, { border: string; text: string }> = {
  primary: { border: 'border-l-primary', text: 'text-primary' },
  success: { border: 'border-l-success', text: 'text-success' },
  info: { border: 'border-l-info', text: 'text-info' },
  warning: { border: 'border-l-warning', text: 'text-warning' },
  danger: { border: 'border-l-danger', text: 'text-danger' },
};

/** Card statistica con bordo sinistro colorato (stile SB Admin 2). */
export function StatCard({
  label,
  value,
  icon: Icon,
  color = 'primary',
  children,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
  color?: StatColor;
  children?: ReactNode;
}) {
  const c = STAT_COLORS[color];
  return (
    <Card className={cn('mb-0 h-full border-l-4 py-2', c.border)}>
      <CardBody className="flex h-full items-center gap-4">
        <div className="min-w-0 flex-1">
          <div className={cn('mb-1 text-xs font-bold uppercase', c.text)}>{label}</div>
          <div className="text-xl font-bold text-gray-800">{value}</div>
          {children}
        </div>
        <Icon className="size-8 shrink-0 text-gray-300" strokeWidth={2.5} aria-hidden />
      </CardBody>
    </Card>
  );
}
