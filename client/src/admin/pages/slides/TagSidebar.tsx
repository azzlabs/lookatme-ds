import type { ListResponse, TagWithCountDto } from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { Settings2 } from 'lucide-react';
import { Link } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { cn } from '../../../lib/cn.js';
import type { ListParams } from '../../../lib/useListParams.js';
import { Card, CardHeader } from '../../../ui/Card.js';
import { Checkbox } from '../../../ui/Form.js';
import { t } from '../../../lib/i18n.js';

/** List of tags with the number of slides: click = filter. */
export function TagSidebar({ list }: { list: ListParams }) {
  const tags = useQuery({
    queryKey: ['tags', 'sidebar'],
    queryFn: () =>
      apiFetch<ListResponse<TagWithCountDto>>('/api/tags?sort=slideCount&order=desc&pageSize=50'),
  });
  const selected = list.state.filters.tags ?? [];
  const mode = list.state.filters.tagMode?.[0] ?? 'any';
  const untagged = list.state.filters.untagged?.[0] === 'true';

  const toggle = (id: string) =>
    list.setFilter(
      'tags',
      selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id],
    );

  return (
    <Card className="lg:sticky lg:top-[calc(var(--spacing-topbar)+1.5rem)]">
      <CardHeader
        title={t('nav.tags')}
        actions={
          <Link
            to="/admin/tags"
            title={t('tagSidebar.manage')}
            aria-label={t('tagSidebar.manage')}
            className="text-gray-400 hover:text-primary"
          >
            <Settings2 className="size-4" />
          </Link>
        }
      />
      <div className="max-h-[60vh] overflow-y-auto py-2">
        {(tags.data?.items ?? []).map((t) => {
          const active = selected.includes(String(t.id));
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => toggle(String(t.id))}
              aria-pressed={active}
              className={cn(
                'flex w-full items-center gap-2 px-4 py-1.5 text-left text-sm hover:bg-gray-100',
                active && 'bg-primary/10 font-bold text-primary',
              )}
            >
              <span className="size-2.5 shrink-0 rounded-full" style={{ background: t.color }} />
              <span className="min-w-0 flex-1 truncate">{t.name}</span>
              <span className="text-xs text-gray-500">{t.slideCount}</span>
            </button>
          );
        })}
        {tags.data && tags.data.items.length === 0 && (
          <p className="px-4 py-2 text-sm text-gray-500">{t('tagSidebar.none')}</p>
        )}
        {tags.data && tags.data.total > tags.data.items.length && (
          <Link to="/admin/tags" className="block px-4 py-1.5 text-sm text-primary hover:underline">
            Tutti i {tags.data.total} tag…
          </Link>
        )}
      </div>
      <div className="space-y-2 border-t border-border px-4 py-3 text-sm">
        {selected.length > 1 && (
          <div
            className="flex items-center gap-2"
            role="radiogroup"
            aria-label={t('tagSidebar.modeAria')}
          >
            <span className="text-gray-500">{t('tagSidebar.slidesWith')}</span>
            {(['any', 'all'] as const).map((m) => (
              <label key={m} className="flex cursor-pointer items-center gap-1">
                <input
                  type="radio"
                  name="tagMode"
                  checked={mode === m}
                  onChange={() => list.setFilter('tagMode', m === 'any' ? [] : ['all'])}
                  className="accent-primary"
                />
                {m === 'any' ? t('tagSidebar.any') : t('tagSidebar.all')}
              </label>
            ))}
          </div>
        )}
        <Checkbox
          label={t('tagSidebar.onlyUntagged')}
          checked={untagged}
          onChange={(e) => list.setFilter('untagged', e.target.checked ? ['true'] : [])}
        />
      </div>
    </Card>
  );
}
