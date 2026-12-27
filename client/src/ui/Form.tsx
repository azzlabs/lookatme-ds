import {
  useId,
  type InputHTMLAttributes,
  type ReactNode,
  type Ref,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from 'react';
import { cn } from '../lib/cn.js';
import { tMaybe } from '../lib/i18n.js';

const control = cn(
  'block w-full rounded-default border border-gray-400 bg-white px-3 py-1.5 text-base text-gray-700',
  'transition-[border-color,box-shadow] placeholder:text-gray-500',
  'focus:border-focus focus:outline-none focus:ring-[0.2rem] focus:ring-primary/25',
  'disabled:bg-gray-200 disabled:opacity-100',
  'aria-invalid:border-danger aria-invalid:focus:ring-danger/25',
);

/** Label, field, hint and error. Wires up id and aria automatically. */
export function Field({
  label,
  error,
  hint,
  required,
  className,
  children,
}: {
  label?: ReactNode;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  className?: string;
  children: (props: {
    id: string;
    'aria-invalid'?: true;
    'aria-describedby'?: string;
  }) => ReactNode;
}) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={cn('mb-4', className)}>
      {label && (
        <label htmlFor={id} className="mb-2 inline-block">
          {label}
          {required && <span className="text-danger"> *</span>}
        </label>
      )}
      {children({
        id,
        ...(error ? { 'aria-invalid': true as const } : {}),
        ...(describedBy ? { 'aria-describedby': describedBy } : {}),
      })}
      {error ? (
        <p id={`${id}-error`} className="mt-1 text-sm text-danger">
          {tMaybe(error)}
        </p>
      ) : (
        hint && (
          <p id={`${id}-hint`} className="mt-1 text-sm text-gray-500">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function Input({
  className,
  pill,
  ref,
  ...rest
}: InputHTMLAttributes<HTMLInputElement> & { pill?: boolean; ref?: Ref<HTMLInputElement> }) {
  return (
    <input
      ref={ref}
      className={cn(control, pill && 'rounded-full px-4 py-3 text-sm', className)}
      {...rest}
    />
  );
}

export function Select({
  className,
  ref,
  ...rest
}: SelectHTMLAttributes<HTMLSelectElement> & { ref?: Ref<HTMLSelectElement> }) {
  return <select ref={ref} className={cn(control, 'pr-8', className)} {...rest} />;
}

export function Textarea({
  className,
  ref,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & { ref?: Ref<HTMLTextAreaElement> }) {
  return <textarea ref={ref} className={cn(control, className)} {...rest} />;
}

export function Checkbox({
  label,
  className,
  ref,
  indeterminate,
  ...rest
}: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & {
  label?: ReactNode;
  indeterminate?: boolean;
  ref?: Ref<HTMLInputElement>;
}) {
  const box = (
    <input
      type="checkbox"
      ref={(el) => {
        if (el) el.indeterminate = !!indeterminate;
        if (typeof ref === 'function') ref(el);
        else if (ref) ref.current = el;
      }}
      className="size-4 shrink-0 cursor-pointer rounded border-gray-400 accent-primary"
      {...rest}
    />
  );
  if (!label) return box;
  return (
    <label className={cn('inline-flex cursor-pointer items-center gap-2', className)}>
      {box}
      <span>{label}</span>
    </label>
  );
}

export function Switch({
  label,
  checked,
  onChange,
  disabled,
}: {
  label: ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label
      className={cn('inline-flex items-center gap-3', disabled ? 'opacity-65' : 'cursor-pointer')}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative h-5 w-9 shrink-0 rounded-full border transition-colors',
          'focus-visible:outline-none focus-visible:ring-[0.2rem] focus-visible:ring-primary/25',
          checked ? 'border-primary bg-primary' : 'border-gray-400 bg-white',
        )}
      >
        <span
          className={cn(
            'absolute top-0.5 size-3.5 rounded-full transition-all',
            checked ? 'left-[1.1rem] bg-white' : 'left-0.5 bg-gray-400',
          )}
        />
      </button>
      <span>{label}</span>
    </label>
  );
}
