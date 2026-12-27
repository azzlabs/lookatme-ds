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
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { epochToZonedInput, zonedDateTimeToEpoch } from '@lookatme/shared';
import { CalendarClock, GripVertical, Infinity as InfinityIcon, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router';
import { useTimezone } from '../../../lib/auth.js';
import { cn } from '../../../lib/cn.js';
import { formatDateTime } from '../../../lib/format.js';
import { Button, IconButton } from '../../../ui/Button.js';
import { Checkbox, Field, Input, Switch } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { TagList } from '../../../ui/Tags.js';
import { msToSec, secToMs } from '../slides/slideMeta.js';
import { SlideThumb, SlideTypeLabel } from '../slides/slideUi.js';
import { itemDuration, itemUntilEnd, type EditorItem } from './channelEditorState.js';
import { formatDuration, t, tNode } from '../../../lib/i18n.js';

export function ChannelItemsList({
  items,
  onChange,
  selected,
  onSelect,
  filter,
  readOnly,
}: {
  items: EditorItem[];
  onChange: (items: EditorItem[]) => void;
  selected: Set<string>;
  onSelect: (keys: Set<string>) => void;
  /** Search text: with an active filter dragging is disabled. */
  filter: string;
  readOnly: boolean;
}) {
  const [validityFor, setValidityFor] = useState<EditorItem | null>(null);
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 5 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const q = filter.trim().toLowerCase();
  const visible = q
    ? items.filter(
        (i) =>
          i.slide.name.toLowerCase().includes(q) ||
          i.slide.tags.some((t) => t.name.toLowerCase().includes(q)),
      )
    : items;

  const patch = (key: string, p: Partial<EditorItem>) =>
    onChange(items.map((i) => (i.key === key ? { ...i, ...p } : i)));
  const move = (key: string, to: 'top' | 'bottom') => {
    const it = items.find((i) => i.key === key)!;
    const rest = items.filter((i) => i.key !== key);
    onChange(to === 'top' ? [it, ...rest] : [...rest, it]);
  };
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    const from = items.findIndex((i) => i.key === e.active.id);
    const to = items.findIndex((i) => i.key === e.over!.id);
    onChange(arrayMove(items, from, to));
  };
  const toggleSel = (key: string) => {
    const next = new Set(selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    onSelect(next);
  };

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={visible.map((i) => i.key)} strategy={verticalListSortingStrategy}>
          <ul className="divide-y divide-border">
            {visible.map((item) => (
              <Row
                key={item.key}
                item={item}
                index={items.indexOf(item)}
                dragDisabled={!!q || readOnly}
                readOnly={readOnly}
                selected={selected.has(item.key)}
                onSelect={() => toggleSel(item.key)}
                onPatch={(p) => patch(item.key, p)}
                onRemove={() => onChange(items.filter((i) => i.key !== item.key))}
                onMove={(to) => move(item.key, to)}
                onValidity={() => setValidityFor(item)}
              />
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <ValidityModal
        item={validityFor}
        onClose={() => setValidityFor(null)}
        onSave={(validFrom, validTo) => {
          if (validityFor) patch(validityFor.key, { validFrom, validTo });
          setValidityFor(null);
        }}
      />
    </>
  );
}

function Row({
  item,
  index,
  dragDisabled,
  readOnly,
  selected,
  onSelect,
  onPatch,
  onRemove,
  onMove,
  onValidity,
}: {
  item: EditorItem;
  index: number;
  dragDisabled: boolean;
  readOnly: boolean;
  selected: boolean;
  onSelect: () => void;
  onPatch: (p: Partial<EditorItem>) => void;
  onRemove: () => void;
  onMove: (to: 'top' | 'bottom') => void;
  onValidity: () => void;
}) {
  const tz = useTimezone();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.key,
    disabled: dragDisabled,
  });
  const untilEnd = itemUntilEnd(item);
  const hasValidity = item.validFrom !== null || item.validTo !== null;
  // Reference instant fixed at mount: enough to flag expired slides.
  const [now] = useState(() => Date.now());
  const expired = item.validTo !== null && item.validTo <= now;

  return (
    <li
      ref={setNodeRef}
      style={{
        transform: CSS.Transform.toString(transform),
        transition,
        // Channels with hundreds of slides: rows out of view are neither laid out nor painted.
        contentVisibility: isDragging ? undefined : 'auto',
        containIntrinsicSize: 'auto 72px',
      }}
      className={cn(
        'flex items-center gap-3 bg-white px-3 py-2',
        isDragging && 'relative z-10 shadow-card',
        selected && 'bg-primary/5',
        (!item.isEnabled || expired) && 'opacity-60',
      )}
    >
      {!readOnly && (
        <button
          type="button"
          {...attributes}
          {...listeners}
          disabled={dragDisabled}
          aria-label={t('channelItems.move', { name: item.slide.name })}
          title={
            dragDisabled ? t('channelItems.removeFilterToDrag') : t('channelItems.dragToReorder')
          }
          className={cn(
            'text-gray-400',
            dragDisabled
              ? 'cursor-not-allowed opacity-40'
              : 'cursor-grab hover:text-gray-700 active:cursor-grabbing',
          )}
        >
          <GripVertical className="size-4" />
        </button>
      )}
      {!readOnly && (
        <Checkbox
          aria-label={t('list.selectRow', { label: item.slide.name })}
          checked={selected}
          onChange={onSelect}
        />
      )}
      <span className="w-6 text-right text-xs text-gray-400">{index + 1}</span>
      <Link
        to={`/admin/slides/${item.slide.id}`}
        className="w-24 shrink-0 overflow-hidden rounded border border-border"
      >
        <SlideThumb slide={item.slide} />
      </Link>
      <div className="min-w-0 flex-1">
        <div className="truncate font-bold text-gray-800" title={item.slide.name}>
          {item.slide.name}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
          <SlideTypeLabel type={item.slide.type} />
          {hasValidity && (
            <span
              className={cn(
                'inline-flex items-center gap-1',
                expired ? 'text-danger' : 'text-info',
              )}
            >
              <CalendarClock className="size-3.5" aria-hidden />
              {item.validFrom
                ? t('channelItems.validFrom', { date: formatDateTime(item.validFrom, tz) })
                : ''}
              {item.validFrom && item.validTo ? ' ' : ''}
              {item.validTo
                ? t('channelItems.validTo', { date: formatDateTime(item.validTo, tz) })
                : ''}
              {expired && ` ${t('channelItems.expired')}`}
            </span>
          )}
        </div>
        <TagList tags={item.slide.tags} max={3} />
      </div>
      <div className="w-28 shrink-0">
        <div className="relative">
          <Input
            type="number"
            min={1}
            step={0.5}
            aria-label={t('channelItems.durationOf', { name: item.slide.name })}
            disabled={readOnly}
            value={item.durationMs === null ? '' : msToSec(item.durationMs)}
            placeholder={
              untilEnd ? t('channelItems.videoEnd') : String(msToSec(item.slide.defaultDurationMs))
            }
            onChange={(e) => {
              const v = e.target.value;
              onPatch({ durationMs: v === '' ? null : Math.max(1000, secToMs(Number(v))) });
            }}
            className="py-1 pr-6 text-sm"
          />
          <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-xs text-gray-400">
            s
          </span>
        </div>
        <div
          className="mt-0.5 flex items-center gap-1 text-[11px] text-gray-500"
          title={t('channelItems.effectiveDuration')}
        >
          {untilEnd && <InfinityIcon className="size-3" aria-label={t('channelItems.untilEnd')} />}
          {formatDuration(itemDuration(item))}
        </div>
      </div>
      {!readOnly && (
        <>
          <Switch
            label={<span className="sr-only">{t('channelEditor.enable')}</span>}
            checked={item.isEnabled}
            onChange={(v) => onPatch({ isEnabled: v })}
          />
          <div className="flex shrink-0 items-center">
            <IconButton
              icon={CalendarClock}
              label={t('channelItems.validity')}
              onClick={onValidity}
              className={hasValidity ? 'text-info' : undefined}
            />
            <MoveMenu onMove={onMove} />
            <IconButton
              icon={Trash2}
              label={t('channelItems.removeFromChannel', { name: item.slide.name })}
              onClick={onRemove}
              className="hover:text-danger"
            />
          </div>
        </>
      )}
    </li>
  );
}

function MoveMenu({ onMove }: { onMove: (to: 'top' | 'bottom') => void }) {
  return (
    <span className="hidden xl:inline-flex">
      <button
        type="button"
        onClick={() => onMove('top')}
        title={t('channelItems.moveToTop')}
        aria-label={t('channelItems.moveToTop')}
        className="rounded px-1 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-800"
      >
        ⤒
      </button>
      <button
        type="button"
        onClick={() => onMove('bottom')}
        title={t('channelItems.moveToBottom')}
        aria-label={t('channelItems.moveToBottom')}
        className="rounded px-1 text-xs text-gray-400 hover:bg-gray-200 hover:text-gray-800"
      >
        ⤓
      </button>
    </span>
  );
}

function ValidityModal({
  item,
  onClose,
  onSave,
}: {
  item: EditorItem | null;
  onClose: () => void;
  onSave: (from: number | null, to: number | null) => void;
}) {
  const tz = useTimezone();
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [lastKey, setLastKey] = useState<string | null>(null);
  // Initializes the fields when the dialog opens for another item.
  if (item && item.key !== lastKey) {
    setLastKey(item.key);
    setFrom(item.validFrom ? epochToZonedInput(item.validFrom, tz) : '');
    setTo(item.validTo ? epochToZonedInput(item.validTo, tz) : '');
  }
  const fromMs = from ? zonedDateTimeToEpoch(from, tz) : null;
  const toMs = to ? zonedDateTimeToEpoch(to, tz) : null;
  const invalid = fromMs !== null && toMs !== null && toMs <= fromMs;

  return (
    <Modal
      open={!!item}
      onClose={() => {
        setLastKey(null);
        onClose();
      }}
      title={t('channelItems.validity')}
      size="sm"
      footer={
        <>
          <Button variant="link" className="mr-auto" onClick={() => onSave(null, null)}>
            {t('channelItems.alwaysValid')}
          </Button>
          <Button variant="secondary" onClick={onClose}>
            {t('common.cancel')}
          </Button>
          <Button variant="info" disabled={invalid} onClick={() => onSave(fromMs, toMs)}>
            {t('channelItems.apply')}
          </Button>
        </>
      }
    >
      <p className="mb-4 text-sm">
        {tNode('channelItems.validityHint', { tz: <strong>{tz}</strong> })}
      </p>
      <Field label={t('audit.from')}>
        {(a) => (
          <Input
            {...a}
            type="datetime-local"
            value={from}
            onChange={(e) => setFrom(e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t('channelItems.toExcluded')}
        error={invalid ? t('channelItems.mustBeAfterStart') : undefined}
        className="mb-0"
      >
        {(a) => (
          <Input {...a} type="datetime-local" value={to} onChange={(e) => setTo(e.target.value)} />
        )}
      </Field>
    </Modal>
  );
}
