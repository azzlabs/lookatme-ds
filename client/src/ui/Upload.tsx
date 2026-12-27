import { CircleAlert, CircleCheck, CloudUpload, Copy, X } from 'lucide-react';
import { useId, useRef, useState, type DragEvent, type ReactNode } from 'react';
import { cn } from '../lib/cn.js';
import { formatBytes, t } from '../lib/i18n.js';

/** File drop area (also clickable). */
export function Dropzone({
  accept,
  multiple = true,
  onFiles,
  disabled,
  title = t('upload.dropTitle'),
  hint,
  compact,
}: {
  accept: string;
  multiple?: boolean;
  onFiles: (files: File[]) => void;
  disabled?: boolean;
  title?: string;
  hint?: ReactNode;
  compact?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const id = useId();

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (disabled) return;
    const files = [...e.dataTransfer.files];
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };

  return (
    <label
      htmlFor={id}
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
      className={cn(
        'flex cursor-pointer flex-col items-center justify-center rounded-default border-2 border-dashed text-center transition-colors',
        compact ? 'gap-1 px-4 py-4' : 'gap-2 px-6 py-10',
        over ? 'border-primary bg-primary/5' : 'border-gray-300 bg-gray-100 hover:border-gray-400',
        disabled && 'pointer-events-none opacity-60',
      )}
    >
      <CloudUpload className={cn(compact ? 'size-6' : 'size-10', 'text-gray-400')} aria-hidden />
      <span className="text-gray-800">{title}</span>
      {hint && <span className="text-sm text-gray-500">{hint}</span>}
      <input
        ref={input}
        id={id}
        type="file"
        accept={accept}
        multiple={multiple}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.length) onFiles(files);
          e.target.value = '';
        }}
      />
    </label>
  );
}

export function ProgressBar({
  value,
  tone = 'primary',
  className,
  label,
}: {
  /** 0–1 */
  value: number;
  tone?: 'primary' | 'success' | 'danger' | 'warning' | 'info';
  className?: string;
  label?: string;
}) {
  const colors = {
    primary: 'bg-primary',
    success: 'bg-success',
    danger: 'bg-danger',
    warning: 'bg-warning',
    info: 'bg-info',
  };
  const pct = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      aria-label={label}
      className={cn('h-2 overflow-hidden rounded-full bg-gray-200', className)}
    >
      <div
        className={cn('h-full rounded-full transition-[width]', colors[tone])}
        style={{ width: `${pct}%` }}
      />
    </div>
  );
}

export interface UploadItem {
  key: string;
  file: File;
  progress: number;
  status: 'pending' | 'uploading' | 'done' | 'duplicate' | 'error';
  error?: string;
}

/** List of files being uploaded with progress and outcome. */
export function UploadList({
  items,
  onRemove,
}: {
  items: UploadItem[];
  onRemove?: (key: string) => void;
}) {
  if (!items.length) return null;
  return (
    <ul className="mt-3 divide-y divide-border rounded-default border border-border">
      {items.map((it) => (
        <li key={it.key} className="flex items-center gap-3 px-3 py-2 text-sm">
          <div className="min-w-0 flex-1">
            <div className="flex items-center justify-between gap-2">
              <span className="truncate text-gray-800">{it.file.name}</span>
              <span className="shrink-0 text-xs text-gray-500">{formatBytes(it.file.size)}</span>
            </div>
            {it.status === 'uploading' && (
              <ProgressBar value={it.progress} className="mt-1 h-1.5" />
            )}
            {it.status === 'error' && <p className="text-xs text-danger">{it.error}</p>}
            {it.status === 'duplicate' && (
              <p className="text-xs text-gray-500">{t('upload.duplicate')}</p>
            )}
          </div>
          {it.status === 'done' && (
            <CircleCheck
              className="size-4 shrink-0 text-success"
              aria-label={t('upload.uploaded')}
            />
          )}
          {it.status === 'duplicate' && (
            <Copy className="size-4 shrink-0 text-info" aria-label={t('upload.duplicateShort')} />
          )}
          {it.status === 'error' && (
            <CircleAlert className="size-4 shrink-0 text-danger" aria-label={t('common.error')} />
          )}
          {it.status === 'pending' && onRemove && (
            <button
              type="button"
              onClick={() => onRemove(it.key)}
              aria-label={t('upload.remove', { name: it.file.name })}
              className="text-gray-400 hover:text-gray-800"
            >
              <X className="size-4" />
            </button>
          )}
        </li>
      ))}
    </ul>
  );
}

/** Simple tabs (e.g. PDF / Images). */
export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
}: {
  tabs: { value: T; label: ReactNode }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div role="tablist" className="mb-4 flex border-b border-border">
      {tabs.map((t) => (
        <button
          key={t.value}
          type="button"
          role="tab"
          aria-selected={value === t.value}
          onClick={() => onChange(t.value)}
          className={cn(
            '-mb-px border-b-2 px-4 py-2 transition-colors',
            value === t.value
              ? 'border-primary font-bold text-primary'
              : 'border-transparent text-gray-600 hover:text-gray-900',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}
