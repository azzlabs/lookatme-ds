import { LoaderCircle, type LucideIcon } from 'lucide-react';
import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link, type LinkProps } from 'react-router';
import { cn } from '../lib/cn.js';

export type ButtonVariant =
  'primary' | 'secondary' | 'success' | 'info' | 'warning' | 'danger' | 'light' | 'link';
export type ButtonSize = 'sm' | 'md' | 'lg';

const VARIANTS: Record<ButtonVariant, string> = {
  primary: 'bg-primary border-primary text-white hover:bg-[#2e59d9] hover:border-[#2653d4]',
  secondary: 'bg-secondary border-secondary text-white hover:bg-[#717384] hover:border-[#6b6d7d]',
  success: 'bg-success border-success text-white hover:bg-[#17a673] hover:border-[#169b6b]',
  info: 'bg-info border-info text-white hover:bg-[#2c9faf] hover:border-[#2a96a5]',
  warning: 'bg-warning border-warning text-white hover:bg-[#f4b619] hover:border-[#f4b30d]',
  danger: 'bg-danger border-danger text-white hover:bg-[#e02d1b] hover:border-[#d52a1a]',
  light: 'bg-gray-100 border-gray-100 text-gray-900 hover:bg-gray-200 hover:border-gray-200',
  link: 'border-transparent bg-transparent text-primary hover:text-[#224abe] hover:underline',
};

const SIZES: Record<ButtonSize, string> = {
  sm: 'px-2 py-1 text-sm',
  md: 'px-3 py-1.5 text-base',
  lg: 'px-4 py-2 text-lg',
};

const SPLIT_SIZES: Record<ButtonSize, { icon: string; text: string }> = {
  sm: { icon: 'px-2 py-1', text: 'px-2 py-1 text-sm' },
  md: { icon: 'px-3 py-1.5', text: 'px-3 py-1.5' },
  lg: { icon: 'px-4 py-2', text: 'px-4 py-2 text-lg' },
};

interface StyleProps {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Icona a sinistra. Con `split` viene mostrata nel riquadro scuro come in SB Admin 2. */
  icon?: LucideIcon;
  split?: boolean;
  pill?: boolean;
  block?: boolean;
  loading?: boolean;
}

export function buttonClasses({
  variant = 'primary',
  size = 'md',
  split,
  pill,
  block,
  className,
}: StyleProps & { className?: string }) {
  return cn(
    'inline-flex select-none items-center justify-center gap-2 border font-normal leading-normal transition-colors',
    'focus-visible:outline-none focus-visible:ring-[0.2rem] focus-visible:ring-primary/25',
    'disabled:pointer-events-none disabled:opacity-65 cursor-pointer',
    VARIANTS[variant],
    !split && SIZES[size],
    split && 'gap-0 overflow-hidden p-0',
    pill ? 'rounded-full' : 'rounded-default',
    block && 'w-full',
    className,
  );
}

function Content({
  icon: Icon,
  split,
  size = 'md',
  loading,
  children,
}: StyleProps & { children?: ReactNode }) {
  const iconEl = loading ? (
    <LoaderCircle className="size-4 animate-spin" aria-hidden />
  ) : Icon ? (
    <Icon className="size-4" aria-hidden />
  ) : null;

  if (split) {
    return (
      <>
        <span
          className={cn(
            'flex items-center self-stretch bg-black/15 text-white/50',
            SPLIT_SIZES[size].icon,
          )}
        >
          {iconEl}
        </span>
        <span className={SPLIT_SIZES[size].text}>{children}</span>
      </>
    );
  }
  return (
    <>
      {iconEl}
      {children}
    </>
  );
}

export type ButtonProps = StyleProps & ButtonHTMLAttributes<HTMLButtonElement>;

export function Button({
  variant,
  size,
  icon,
  split,
  pill,
  block,
  loading,
  className,
  children,
  type = 'button',
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type={type}
      className={buttonClasses({ variant, size, split, pill, block, className })}
      disabled={disabled || loading}
      {...rest}
    >
      <Content icon={icon} split={split} size={size} loading={loading}>
        {children}
      </Content>
    </button>
  );
}

export function ButtonLink({
  variant,
  size,
  icon,
  split,
  pill,
  block,
  className,
  children,
  ...rest
}: StyleProps & LinkProps) {
  return (
    <Link className={buttonClasses({ variant, size, split, pill, block, className })} {...rest}>
      <Content icon={icon} split={split} size={size}>
        {children}
      </Content>
    </Link>
  );
}

/** Bottone con sola icona (es. azioni nelle righe delle tabelle). */
export function IconButton({
  icon: Icon,
  label,
  className,
  ...rest
}: { icon: LucideIcon; label: string } & ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      className={cn(
        'inline-flex size-8 items-center justify-center rounded-full text-gray-500 transition-colors',
        'hover:bg-gray-200 hover:text-gray-800 focus-visible:outline-none focus-visible:ring-[0.2rem] focus-visible:ring-primary/25',
        className,
      )}
      {...rest}
    >
      <Icon className="size-4" aria-hidden />
    </button>
  );
}
