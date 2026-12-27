import type { TagDto } from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { Plus, X } from 'lucide-react';
import { useId, useRef, useState, type KeyboardEvent } from 'react';
import { apiFetch } from '../lib/api.js';
import { cn } from '../lib/cn.js';
import { t } from '../lib/i18n.js';

/** Light or dark text depending on the background color. */
function textOn(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  return 0.299 * r + 0.587 * g + 0.114 * b > 160 ? '#3a3b45' : '#ffffff';
}

export function TagBadge({
  tag,
  onClick,
  onRemove,
  className,
}: {
  tag: Pick<TagDto, 'name' | 'color'>;
  onClick?: () => void;
  onRemove?: () => void;
  className?: string;
}) {
  const style = { background: tag.color, color: textOn(tag.color) };
  const cls = cn(
    'inline-flex max-w-full items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold whitespace-nowrap',
    className,
  );
  const label = <span className="truncate">{tag.name}</span>;
  if (onRemove) {
    return (
      <span className={cls} style={style}>
        {label}
        <button
          type="button"
          onClick={onRemove}
          aria-label={t('tags.removeTag', { name: tag.name })}
          className="-mr-1 rounded-full p-0.5 hover:bg-black/15"
        >
          <X className="size-3" aria-hidden />
        </button>
      </span>
    );
  }
  if (onClick) {
    return (
      <button type="button" onClick={onClick} className={cn(cls, 'hover:opacity-85')} style={style}>
        {label}
      </button>
    );
  }
  return (
    <span className={cls} style={style}>
      {label}
    </span>
  );
}

export function TagList({ tags, max = 4 }: { tags: TagDto[]; max?: number }) {
  if (!tags.length) return null;
  const shown = tags.slice(0, max);
  return (
    <div className="flex flex-wrap gap-1">
      {shown.map((t) => (
        <TagBadge key={t.id} tag={t} />
      ))}
      {tags.length > max && <span className="text-xs text-gray-500">+{tags.length - max}</span>}
    </div>
  );
}

/** Tag chosen in a TagInput: existing (with id) or new (name only). */
export interface TagChoice {
  id?: number;
  name: string;
  color: string;
}

export const toTagRefs = (choices: TagChoice[]) => ({
  tagIds: choices.filter((c) => c.id !== undefined).map((c) => c.id!),
  newTags: choices.filter((c) => c.id === undefined).map((c) => c.name),
});

/** Field with tag autocomplete; Enter creates a new tag if it doesn't exist. */
export function TagInput({
  value,
  onChange,
  placeholder = t('tags.addPlaceholder'),
  allowCreate = true,
  id,
}: {
  value: TagChoice[];
  onChange: (v: TagChoice[]) => void;
  placeholder?: string;
  allowCreate?: boolean;
  id?: string;
}) {
  const [text, setText] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const q = text.trim();

  const suggestions = useQuery({
    queryKey: ['tags', 'suggest', q],
    queryFn: () => apiFetch<TagDto[]>(`/api/tags/suggest?q=${encodeURIComponent(q)}`),
    enabled: open,
    staleTime: 10_000,
  });

  const chosen = new Set(value.map((v) => v.name.toLowerCase()));
  const options = (suggestions.data ?? []).filter((t) => !chosen.has(t.name.toLowerCase()));
  const exact = (suggestions.data ?? []).some((t) => t.name.toLowerCase() === q.toLowerCase());
  const canCreate =
    allowCreate && q.length > 0 && q.length <= 50 && !exact && !chosen.has(q.toLowerCase());
  const total = options.length + (canCreate ? 1 : 0);

  const add = (choice: TagChoice) => {
    if (!chosen.has(choice.name.toLowerCase())) onChange([...value, choice]);
    setText('');
    setHighlight(0);
    inputRef.current?.focus();
  };

  const pick = (i: number) => {
    const t = options[i];
    if (t) add({ id: t.id, name: t.name, color: t.color });
    else if (canCreate) add({ name: q, color: '#858796' });
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setOpen(true);
      setHighlight((h) => Math.min(h + 1, Math.max(total - 1, 0)));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setHighlight((h) => Math.max(h - 1, 0));
    } else if (e.key === 'Enter' || e.key === ',') {
      if (!q && e.key === 'Enter') return;
      e.preventDefault();
      pick(highlight);
    } else if (e.key === 'Backspace' && !text && value.length) {
      onChange(value.slice(0, -1));
    } else if (e.key === 'Escape') {
      setOpen(false);
    }
  };

  return (
    <div className="relative">
      <div
        className="flex min-h-[2.375rem] flex-wrap items-center gap-1 rounded-default border border-gray-400 bg-white px-2 py-1 focus-within:border-focus focus-within:ring-[0.2rem] focus-within:ring-primary/25"
        onClick={() => inputRef.current?.focus()}
      >
        {value.map((v) => (
          <TagBadge
            key={v.name}
            tag={v}
            onRemove={() => onChange(value.filter((x) => x.name !== v.name))}
          />
        ))}
        <input
          ref={inputRef}
          id={id}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onKeyDown={onKeyDown}
          placeholder={value.length ? '' : placeholder}
          role="combobox"
          aria-expanded={open}
          aria-controls={listId}
          aria-autocomplete="list"
          className="min-w-24 flex-1 border-0 bg-transparent px-1 py-0.5 text-sm outline-none"
        />
      </div>
      {open && total > 0 && (
        <ul
          id={listId}
          role="listbox"
          className="mt-1 max-h-48 w-full overflow-y-auto rounded-default border border-border bg-white py-1 shadow-card"
        >
          {options.map((t, i) => (
            <li
              key={t.id}
              role="option"
              aria-selected={i === highlight}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(i);
              }}
              onMouseEnter={() => setHighlight(i)}
              className={cn(
                'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm',
                i === highlight && 'bg-gray-100',
              )}
            >
              <span className="size-3 rounded-full" style={{ background: t.color }} />
              <span className="text-gray-900">{t.name}</span>
            </li>
          ))}
          {canCreate && (
            <li
              role="option"
              aria-selected={highlight === options.length}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(options.length);
              }}
              onMouseEnter={() => setHighlight(options.length)}
              className={cn(
                'flex cursor-pointer items-center gap-2 px-3 py-1.5 text-sm text-primary',
                highlight === options.length && 'bg-gray-100',
              )}
            >
              <Plus className="size-3.5" aria-hidden /> {t('tags.createTag', { name: q })}
            </li>
          )}
        </ul>
      )}
    </div>
  );
}
