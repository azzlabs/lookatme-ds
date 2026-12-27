import { type LayerType } from '@lookatme/shared';
import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { Eye, EyeOff, GripVertical, LayoutGrid, Lock, Unlock, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { cn } from '../../../../lib/cn.js';
import { Input } from '../../../../ui/Form.js';
import { PALETTE_DRAG_TYPE } from './EditorCanvas.js';
import { LAYER_ICONS } from './icons.js';
import { layerName, type EditorLayer } from './model.js';
import { t } from '../../../../lib/i18n.js';

const PALETTE: LayerType[] = ['image', 'video', 'widget', 'frame', 'text', 'shape', 'slide'];

export function PanelTitle({ children, actions }: { children: ReactNode; actions?: ReactNode }) {
  return (
    <div className="flex items-center justify-between border-b border-border px-3 py-2">
      <h2 className="text-xs font-extrabold tracking-wider text-primary uppercase">{children}</h2>
      {actions}
    </div>
  );
}

/** Layer types: click = adds at the center, drag = adds at the drop point. */
export function Palette({
  onAdd,
  onGrid,
  disabled,
}: {
  onAdd: (type: LayerType) => void;
  onGrid: () => void;
  disabled?: boolean;
}) {
  return (
    <div>
      <PanelTitle>{t('composition.add')}</PanelTitle>
      <div className="grid grid-cols-2 gap-1 p-2">
        {PALETTE.map((type) => {
          const Icon = LAYER_ICONS[type];
          return (
            <button
              key={type}
              type="button"
              disabled={disabled}
              draggable={!disabled}
              onDragStart={(e) => {
                e.dataTransfer.setData(PALETTE_DRAG_TYPE, type);
                e.dataTransfer.effectAllowed = 'copy';
              }}
              onClick={() => onAdd(type)}
              title={t('composition.addLayerTitle', { type: t(`layerTypes.${type}`) })}
              className="flex items-center gap-2 rounded-default px-2 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
            >
              <Icon className="size-4 text-primary" aria-hidden />
              {t(`layerTypes.${type}`)}
            </button>
          );
        })}
        <button
          type="button"
          disabled={disabled}
          onClick={onGrid}
          title={t('composition.splitTitle')}
          className="flex items-center gap-2 rounded-default px-2 py-1.5 text-left text-sm text-gray-700 hover:bg-gray-100 disabled:opacity-50"
        >
          <LayoutGrid className="size-4 text-primary" aria-hidden />
          {t('composition.grid')}
        </button>
      </div>
    </div>
  );
}

/** List of layers, from topmost to bottommost; draggable to change the order. */
export function LayersPanel({
  layers,
  selected,
  errorIds,
  onSelect,
  onReorder,
  onToggle,
  onRename,
  disabled,
}: {
  layers: EditorLayer[];
  selected: string[];
  errorIds: Set<string>;
  onSelect: (id: string, additive: boolean) => void;
  /** New position in the drawing order (0 = bottom). */
  onReorder: (id: string, paintIndex: number) => void;
  onToggle: (id: string, key: 'hidden' | 'locked') => void;
  onRename: (id: string, name: string) => void;
  disabled?: boolean;
}) {
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const topFirst = [...layers].reverse();

  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const to = topFirst.findIndex((l) => l.id === e.over!.id);
    onReorder(String(e.active.id), layers.length - 1 - to);
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <PanelTitle>{t('composition.layers')}</PanelTitle>
      {!layers.length ? (
        <p className="p-3 text-sm text-gray-500">{t('composition.noLayers')}</p>
      ) : (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={topFirst.map((l) => l.id)} strategy={verticalListSortingStrategy}>
            <ul
              className="min-h-0 flex-1 overflow-y-auto py-1"
              aria-label={t('composition.layers')}
            >
              {topFirst.map((l) => (
                <LayerRow
                  key={l.id}
                  layer={l}
                  selected={selected.includes(l.id)}
                  error={errorIds.has(l.id)}
                  onSelect={onSelect}
                  onToggle={onToggle}
                  onRename={onRename}
                  disabled={disabled}
                />
              ))}
            </ul>
          </SortableContext>
        </DndContext>
      )}
    </div>
  );
}

function LayerRow({
  layer,
  selected,
  error,
  onSelect,
  onToggle,
  onRename,
  disabled,
}: {
  layer: EditorLayer;
  selected: boolean;
  error: boolean;
  onSelect: (id: string, additive: boolean) => void;
  onToggle: (id: string, key: 'hidden' | 'locked') => void;
  onRename: (id: string, name: string) => void;
  disabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: layer.id,
    disabled,
  });
  const [editing, setEditing] = useState(false);
  const Icon = LAYER_ICONS[layer.content.type];
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        'group flex items-center gap-1 px-1 py-0.5 text-sm',
        selected ? 'bg-primary/10' : 'hover:bg-gray-100',
        isDragging && 'relative z-10 bg-white shadow',
      )}
    >
      <button
        type="button"
        className="cursor-grab p-0.5 text-gray-400 hover:text-gray-600"
        aria-label={t('channelItems.move', { name: layerName(layer) })}
        {...attributes}
        {...listeners}
      >
        <GripVertical className="size-3.5" />
      </button>
      <Icon
        className={cn('size-3.5 shrink-0', error ? 'text-danger' : 'text-gray-500')}
        aria-hidden
      />
      {editing ? (
        <Input
          autoFocus
          defaultValue={layer.name}
          placeholder={layerName(layer)}
          className="h-6 px-1 py-0 text-sm"
          onBlur={(e) => {
            onRename(layer.id, e.target.value.trim());
            setEditing(false);
          }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') e.currentTarget.blur();
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <button
          type="button"
          onClick={(e) => onSelect(layer.id, e.shiftKey || e.metaKey || e.ctrlKey)}
          onDoubleClick={() => !disabled && setEditing(true)}
          title={t('composition.layerClickHint')}
          className={cn(
            'min-w-0 flex-1 truncate text-left',
            error ? 'font-bold text-danger' : selected ? 'font-bold text-primary' : 'text-gray-700',
            layer.hidden && 'opacity-50',
          )}
        >
          {layerName(layer)}
        </button>
      )}
      <IconToggle
        on={!layer.hidden}
        onIcon={Eye}
        offIcon={EyeOff}
        label={layer.hidden ? t('composition.show') : t('composition.hide')}
        onClick={() => onToggle(layer.id, 'hidden')}
        disabled={disabled}
      />
      <IconToggle
        on={layer.locked}
        onIcon={Lock}
        offIcon={Unlock}
        label={layer.locked ? t('composition.menu.unlock') : t('composition.menu.lock')}
        onClick={() => onToggle(layer.id, 'locked')}
        disabled={disabled}
        dimWhenOff
      />
    </li>
  );
}

function IconToggle({
  on,
  onIcon: OnIcon,
  offIcon: OffIcon,
  label,
  onClick,
  disabled,
  dimWhenOff,
}: {
  on: boolean;
  onIcon: LucideIcon;
  offIcon: LucideIcon;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  dimWhenOff?: boolean;
}) {
  const Icon = on ? OnIcon : OffIcon;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={label}
      aria-label={label}
      className={cn(
        'rounded p-0.5 text-gray-500 hover:bg-gray-200 hover:text-gray-700',
        dimWhenOff && !on && 'opacity-0 group-hover:opacity-100 focus:opacity-100',
        !dimWhenOff && on && 'opacity-0 group-hover:opacity-100 focus:opacity-100',
      )}
    >
      <Icon className="size-3.5" />
    </button>
  );
}

/** Numeric field that accepts intermediate states while typing. */
export function NumField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  disabled,
  digits = 0,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  disabled?: boolean;
  digits?: number;
}) {
  const shown = Number(value.toFixed(digits));
  const [text, setText] = useState(String(shown));
  const [last, setLast] = useState(shown);
  if (shown !== last) {
    setLast(shown);
    setText(String(shown));
  }
  return (
    <label className="flex min-w-0 items-center gap-1 rounded-default border border-gray-300 bg-white px-1.5 focus-within:border-focus focus-within:ring-2 focus-within:ring-primary/25">
      <span className="w-4 shrink-0 text-xs font-bold text-gray-500">{label}</span>
      <input
        type="number"
        inputMode="decimal"
        value={text}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={(e) => {
          setText(e.target.value);
          const n = Number(e.target.value);
          if (e.target.value !== '' && Number.isFinite(n)) {
            onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, n)));
          }
        }}
        onBlur={() => setText(String(shown))}
        onKeyDown={(e) => e.stopPropagation()}
        className="w-full min-w-0 bg-transparent py-1 text-sm text-gray-700 outline-none"
      />
      {suffix && <span className="text-xs text-gray-400">{suffix}</span>}
    </label>
  );
}
