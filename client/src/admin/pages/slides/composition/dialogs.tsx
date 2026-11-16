import type { SlideDto } from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { ChevronRight } from 'lucide-react';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { apiFetch } from '../../../../lib/api.js';
import { cn } from '../../../../lib/cn.js';
import { errorMessage } from '../../../../lib/forms.js';
import { Button } from '../../../../ui/Button.js';
import { Alert } from '../../../../ui/Feedback.js';
import { Field, Input } from '../../../../ui/Form.js';
import { Modal } from '../../../../ui/Modal.js';
import { Spinner } from '../../../../ui/Spinner.js';
import { SlideThumb } from '../slideUi.js';
import { GRID_PRESETS, gridCells, presetCells, type Rect } from './model.js';

// ── Menu contestuale ────────────────────────────────────────────────────────

export interface MenuItem {
  label: string;
  shortcut?: string;
  onClick?: () => void;
  disabled?: boolean;
  danger?: boolean;
  children?: MenuItem[];
}
export type MenuEntry = MenuItem | 'separator';

export function ContextMenu({
  at,
  items,
  onClose,
}: {
  at: { x: number; y: number };
  items: MenuEntry[];
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(at);

  // Resta dentro la finestra.
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setPos({
      x: Math.min(at.x, window.innerWidth - r.width - 8),
      y: Math.min(at.y, window.innerHeight - r.height - 8),
    });
  }, [at]);

  useEffect(() => {
    const close = (e: Event) => {
      if (e instanceof KeyboardEvent && e.key !== 'Escape') return;
      if (e.type === 'pointerdown' && ref.current?.contains(e.target as Node)) return;
      onClose();
    };
    window.addEventListener('pointerdown', close, true);
    window.addEventListener('keydown', close, true);
    window.addEventListener('blur', onClose);
    return () => {
      window.removeEventListener('pointerdown', close, true);
      window.removeEventListener('keydown', close, true);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose]);

  return (
    <div
      ref={ref}
      role="menu"
      className="fixed z-[60] min-w-56 rounded-default border border-border bg-white py-1 text-sm shadow-lg"
      style={{ left: pos.x, top: pos.y }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <MenuList items={items} onClose={onClose} />
    </div>
  );
}

function MenuList({ items, onClose }: { items: MenuEntry[]; onClose: () => void }) {
  return (
    <>
      {items.map((it, i) =>
        it === 'separator' ? (
          <div key={`sep-${i}`} className="my-1 border-t border-border" role="separator" />
        ) : (
          <MenuRow key={it.label} item={it} onClose={onClose} />
        ),
      )}
    </>
  );
}

function MenuRow({ item, onClose }: { item: MenuItem; onClose: () => void }) {
  const [open, setOpen] = useState(false);
  const hasChildren = !!item.children?.length;
  return (
    <div
      className="relative"
      onMouseEnter={() => hasChildren && setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        role="menuitem"
        disabled={item.disabled}
        aria-haspopup={hasChildren || undefined}
        aria-expanded={hasChildren ? open : undefined}
        onClick={() => {
          if (hasChildren) {
            setOpen((o) => !o);
            return;
          }
          item.onClick?.();
          onClose();
        }}
        className={cn(
          'flex w-full items-center gap-4 px-4 py-1.5 text-left hover:bg-gray-100 disabled:cursor-default disabled:text-gray-400 disabled:hover:bg-transparent',
          item.danger ? 'text-danger' : 'text-gray-700',
        )}
      >
        <span className="flex-1">{item.label}</span>
        {item.shortcut && <span className="text-xs text-gray-400">{item.shortcut}</span>}
        {hasChildren && <ChevronRight className="size-4 text-gray-400" aria-hidden />}
      </button>
      {hasChildren && open && !item.disabled && (
        <div
          role="menu"
          className="absolute top-0 left-full z-10 -mt-1 min-w-48 rounded-default border border-border bg-white py-1 shadow-lg"
        >
          <MenuList items={item.children!} onClose={onClose} />
        </div>
      )}
    </div>
  );
}

// ── Strumento griglia ───────────────────────────────────────────────────────

export function GridToolModal({
  open,
  onClose,
  area,
  areaLabel,
  onCreate,
}: {
  open: boolean;
  onClose: () => void;
  /** Area da dividere: la tela o il livello selezionato. */
  area: Rect;
  areaLabel: string;
  onCreate: (cells: Rect[]) => void;
}) {
  const [cols, setCols] = useState(2);
  const [rows, setRows] = useState(2);
  const [gap, setGap] = useState(24);
  const [margin, setMargin] = useState(24);
  const [preset, setPreset] = useState<string | null>(null);

  const cells = preset
    ? presetCells(area, GRID_PRESETS.find((p) => p.id === preset)!.cells, gap, margin)
    : gridCells(area, { cols, rows, gap, margin });
  const scale = Math.min(320 / area.w, 180 / area.h);

  const num = (
    label: string,
    value: number,
    set: (v: number) => void,
    min: number,
    max: number,
  ) => (
    <Field label={label} className="mb-3">
      {(a) => (
        <Input
          {...a}
          type="number"
          min={min}
          max={max}
          value={value}
          onChange={(e) =>
            set(Math.max(min, Math.min(max, Math.round(Number(e.target.value) || 0))))
          }
          onKeyDown={(e) => e.stopPropagation()}
        />
      )}
    </Field>
  );

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Dividi in una griglia"
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Annulla
          </Button>
          <Button
            onClick={() => {
              onCreate(cells);
              onClose();
            }}
          >
            Crea {cells.length} segnaposto
          </Button>
        </>
      }
    >
      <p className="mb-3 text-sm text-gray-600">
        Divide {areaLabel} in riquadri segnaposto: poi con il tasto destro "Sostituisci con…"
        diventano immagini, widget, pagine web o altro. Sono normali livelli liberi.
      </p>
      <div className="mb-4 flex flex-wrap gap-2">
        <Button
          size="sm"
          variant={preset === null ? 'primary' : 'light'}
          onClick={() => setPreset(null)}
        >
          Colonne × righe
        </Button>
        {GRID_PRESETS.map((p) => (
          <Button
            key={p.id}
            size="sm"
            variant={preset === p.id ? 'primary' : 'light'}
            onClick={() => setPreset(p.id)}
          >
            {p.label}
          </Button>
        ))}
      </div>
      <div className="grid gap-6 md:grid-cols-[1fr_auto]">
        <div className="grid grid-cols-2 gap-x-4">
          {preset === null && num('Colonne', cols, setCols, 1, 12)}
          {preset === null && num('Righe', rows, setRows, 1, 12)}
          {num('Spazio tra i riquadri (px)', gap, setGap, 0, 500)}
          {num('Margine esterno (px)', margin, setMargin, 0, 500)}
        </div>
        <div
          className="relative rounded border border-border bg-gray-800"
          style={{ width: area.w * scale, height: area.h * scale }}
          aria-label="Anteprima della griglia"
        >
          {cells.map((c, i) => (
            <div
              key={i}
              className="absolute rounded-sm border border-dashed border-white/70 bg-white/10"
              style={{
                left: (c.x - area.x) * scale,
                top: (c.y - area.y) * scale,
                width: c.w * scale,
                height: c.h * scale,
              }}
            />
          ))}
        </div>
      </div>
    </Modal>
  );
}

// ── Scelta di una slide da includere ────────────────────────────────────────

/** Una delle dimensioni di pagina ammesse dalle liste (PAGE_SIZES). */
const PICK_PAGE_SIZE = 25;

export function SlidePickModal({
  open,
  onClose,
  exclude,
  onPick,
}: {
  open: boolean;
  onClose: () => void;
  /** Slide non includibili (la composizione stessa e quelle che la includono). */
  exclude: Set<number>;
  onPick: (slide: SlideDto) => void;
}) {
  const [q, setQ] = useState('');
  const [page, setPage] = useState(1);
  const qs = new URLSearchParams({
    ...(q ? { q } : {}),
    page: String(page),
    pageSize: String(PICK_PAGE_SIZE),
    sort: 'updatedAt',
    order: 'desc',
  });
  const query = useQuery({
    queryKey: ['slides', 'pick', qs.toString()],
    queryFn: () => apiFetch<{ items: SlideDto[]; total: number }>(`/api/slides?${qs}`),
    enabled: open,
  });
  const pages = Math.max(1, Math.ceil((query.data?.total ?? 0) / PICK_PAGE_SIZE));

  return (
    <Modal open={open} onClose={onClose} title="Includi una slide" size="lg">
      <Input
        type="search"
        placeholder="Cerca per nome o tag"
        value={q}
        onChange={(e) => {
          setQ(e.target.value);
          setPage(1);
        }}
        onKeyDown={(e) => e.stopPropagation()}
        className="mb-3"
        aria-label="Cerca slide"
      />
      {query.isPending ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : query.isError ? (
        <Alert tone="danger">{errorMessage(query.error)}</Alert>
      ) : !query.data?.items.length ? (
        <p className="py-6 text-center text-sm text-gray-500">Nessuna slide trovata.</p>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {query.data.items.map((s) => {
            const blocked = exclude.has(s.id);
            return (
              <li key={s.id}>
                <button
                  type="button"
                  disabled={blocked}
                  title={
                    blocked
                      ? 'Creerebbe un ciclo: questa slide include già la composizione'
                      : s.name
                  }
                  onClick={() => {
                    onPick(s);
                    onClose();
                  }}
                  className="w-full overflow-hidden rounded-default border border-border text-left hover:border-primary disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <SlideThumb slide={s} />
                  <span className="block truncate px-2 py-1 text-sm">{s.name}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <Button
            size="sm"
            variant="light"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
          >
            Precedenti
          </Button>
          <span>
            {page} / {pages}
          </span>
          <Button
            size="sm"
            variant="light"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
          >
            Successive
          </Button>
        </div>
      )}
    </Modal>
  );
}
