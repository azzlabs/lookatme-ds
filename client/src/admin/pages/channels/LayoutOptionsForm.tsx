import {
  EASINGS,
  GRID_OVERFLOWS,
  SCROLL_DIRECTIONS,
  TRANSITIONS,
  type ChannelLayout,
  type GridOptions,
  type LayoutOptions,
  type ScrollOptions,
  type SlideshowOptions,
} from '@lookatme/shared';
import type { ReactNode } from 'react';
import { Checkbox, Field, Input, Select, Switch } from '../../../ui/Form.js';
import { msToSec, secToMs } from '../slides/slideMeta.js';
import { t } from '../../../lib/i18n.js';

const EASING_LABELS: Record<(typeof EASINGS)[number], string> = {
  linear: t('layoutOptions.easing.linear'),
  ease: t('layoutOptions.easing.ease'),
  'ease-in': t('layoutOptions.easing.easeIn'),
  'ease-out': t('layoutOptions.easing.easeOut'),
  'ease-in-out': t('layoutOptions.easing.easeInOut'),
};

const DIRECTION_LABELS: Record<(typeof SCROLL_DIRECTIONS)[number], string> = {
  up: t('layoutOptions.direction.up'),
  down: t('layoutOptions.direction.down'),
  left: t('layoutOptions.direction.left'),
  right: t('layoutOptions.direction.right'),
};

const OVERFLOW_LABELS: Record<(typeof GRID_OVERFLOWS)[number], string> = {
  paginate: t('layoutOptions.overflow.paginate'),
  'rotate-cells': t('layoutOptions.overflow.rotateCells'),
};

type Errors = Record<string, string>;

/** Options specific to the channel's layout (see specs/07-channels.md#layout). */
export function LayoutOptionsForm({
  layout,
  options,
  onChange,
  errors,
}: {
  layout: ChannelLayout;
  options: LayoutOptions;
  onChange: (patch: Partial<LayoutOptions>) => void;
  errors: Errors;
}) {
  switch (layout) {
    case 'slideshow':
      return <SlideshowForm o={options as SlideshowOptions} onChange={onChange} />;
    case 'scroll':
      return <ScrollForm o={options as ScrollOptions} onChange={onChange} errors={errors} />;
    case 'grid':
      return <GridForm o={options as GridOptions} onChange={onChange} errors={errors} />;
  }
}

function TransitionFields({
  transition,
  transitionMs,
  onChange,
}: {
  transition: SlideshowOptions['transition'];
  transitionMs: number;
  onChange: (p: { transition?: SlideshowOptions['transition']; transitionMs?: number }) => void;
}) {
  return (
    <>
      <Field label={t('layoutOptions.transition')}>
        {(a) => (
          <Select
            {...a}
            value={transition}
            onChange={(e) =>
              onChange({ transition: e.target.value as SlideshowOptions['transition'] })
            }
          >
            {TRANSITIONS.map((tr) => (
              <option key={tr} value={tr}>
                {t(`transitions.${tr}`)}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={t('layoutOptions.transitionDuration', { seconds: msToSec(transitionMs) })}>
        {(a) => (
          <input
            {...a}
            type="range"
            min={0}
            max={3000}
            step={100}
            value={transitionMs}
            onChange={(e) => onChange({ transitionMs: Number(e.target.value) })}
            className="w-full accent-primary"
          />
        )}
      </Field>
    </>
  );
}

function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step = 1,
  hint,
  error,
}: {
  label: ReactNode;
  value: number;
  onChange: (v: number) => void;
  min: number;
  max: number;
  step?: number;
  hint?: string;
  error?: string;
}) {
  return (
    <Field label={label} hint={hint} error={error}>
      {(a) => (
        <Input
          {...a}
          type="number"
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          className="max-w-40"
        />
      )}
    </Field>
  );
}

function SlideshowForm({
  o,
  onChange,
}: {
  o: SlideshowOptions;
  onChange: (p: Partial<SlideshowOptions>) => void;
}) {
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <TransitionFields
          transition={o.transition}
          transitionMs={o.transitionMs}
          onChange={onChange}
        />
        <Field label={t('layoutOptions.easingLabel')}>
          {(a) => (
            <Select
              {...a}
              value={o.easing}
              onChange={(e) => onChange({ easing: e.target.value as SlideshowOptions['easing'] })}
            >
              {EASINGS.map((e) => (
                <option key={e} value={e}>
                  {EASING_LABELS[e]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t('layoutOptions.order')}>
          {(a) => (
            <Select
              {...a}
              value={o.order}
              onChange={(e) => onChange({ order: e.target.value as SlideshowOptions['order'] })}
            >
              <option value="sequential">{t('layoutOptions.sequential')}</option>
              <option value="shuffle">{t('layoutOptions.shuffle')}</option>
            </Select>
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <Switch
          label={t('layoutOptions.kenBurns')}
          checked={o.kenBurns}
          onChange={(v) => onChange({ kenBurns: v })}
        />
        <Switch
          label={t('layoutOptions.progressBar')}
          checked={o.showProgress}
          onChange={(v) => onChange({ showProgress: v })}
        />
      </div>
    </>
  );
}

function ScrollForm({
  o,
  onChange,
  errors,
}: {
  o: ScrollOptions;
  onChange: (p: Partial<ScrollOptions>) => void;
  errors: Errors;
}) {
  const e = (k: string) => errors[`layoutOptions.${k}`];
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label={t('layoutOptions.directionLabel')}>
          {(a) => (
            <Select
              {...a}
              value={o.direction}
              onChange={(ev) =>
                onChange({ direction: ev.target.value as ScrollOptions['direction'] })
              }
            >
              {SCROLL_DIRECTIONS.map((d) => (
                <option key={d} value={d}>
                  {DIRECTION_LABELS[d]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <NumberField
          label={t('layoutOptions.speed')}
          value={o.speed}
          min={5}
          max={2000}
          onChange={(speed) => onChange({ speed })}
          hint={t('layoutOptions.speedHint')}
          error={e('speed')}
        />
        <NumberField
          label={t('layoutOptions.gap')}
          value={o.gap}
          min={0}
          max={1000}
          onChange={(gap) => onChange({ gap })}
          error={e('gap')}
        />
        <NumberField
          label={t('layoutOptions.pause')}
          value={msToSec(o.pauseOnEachMs)}
          min={0}
          max={600}
          step={0.5}
          onChange={(v) => onChange({ pauseOnEachMs: secToMs(v) })}
          hint={t('layoutOptions.pauseHint')}
          error={e('pauseOnEachMs')}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Checkbox
          label={t('layoutOptions.fixedSize')}
          checked={o.itemSize === 'fixed'}
          onChange={(ev) => onChange({ itemSize: ev.target.checked ? 'fixed' : 'fit' })}
        />
        {o.itemSize === 'fixed' && (
          <label className="flex items-center gap-2 text-sm">
            <Input
              type="number"
              min={50}
              max={8000}
              value={o.itemSizePx}
              onChange={(ev) => onChange({ itemSizePx: Number(ev.target.value) })}
              className="w-28"
              aria-label={t('layoutOptions.sizeAria')}
            />
            px
          </label>
        )}
      </div>
      <p className="text-sm text-gray-500">
        {o.itemSize === 'fit'
          ? t('layoutOptions.scrollFitHint')
          : t('layoutOptions.scrollFixedHint')}{' '}
        {t('layoutOptions.scrollDurationsHint')}
      </p>
    </>
  );
}

function GridForm({
  o,
  onChange,
  errors,
}: {
  o: GridOptions;
  onChange: (p: Partial<GridOptions>) => void;
  errors: Errors;
}) {
  const e = (k: string) => errors[`layoutOptions.${k}`];
  const transparent = o.cellBackground === 'transparent';
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <NumberField
          label={t('layoutOptions.columns')}
          value={o.columns}
          min={1}
          max={6}
          onChange={(columns) => onChange({ columns })}
          error={e('columns')}
        />
        <NumberField
          label={t('layoutOptions.rows')}
          value={o.rows}
          min={1}
          max={6}
          onChange={(rows) => onChange({ rows })}
          error={e('rows')}
        />
        <NumberField
          label={t('layoutOptions.cellGap')}
          value={o.gap}
          min={0}
          max={400}
          onChange={(gap) => onChange({ gap })}
        />
        <NumberField
          label={t('layoutOptions.padding')}
          value={o.padding}
          min={0}
          max={400}
          onChange={(padding) => onChange({ padding })}
        />
        <NumberField
          label={t('layoutOptions.radius')}
          value={o.cellRadius}
          min={0}
          max={400}
          onChange={(cellRadius) => onChange({ cellRadius })}
        />
        <Field label={t('layoutOptions.cellBackground')}>
          {(a) => (
            <div className="flex items-center gap-3">
              {!transparent && (
                <input
                  {...a}
                  type="color"
                  value={o.cellBackground}
                  onChange={(ev) => onChange({ cellBackground: ev.target.value })}
                  className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
                />
              )}
              <Checkbox
                label={t('common.transparent')}
                checked={transparent}
                onChange={(ev) =>
                  onChange({ cellBackground: ev.target.checked ? 'transparent' : '#222222' })
                }
              />
            </div>
          )}
        </Field>
        <Field label={t('layoutOptions.mediaFit')}>
          {(a) => (
            <Select
              {...a}
              value={o.fit}
              onChange={(ev) => onChange({ fit: ev.target.value as GridOptions['fit'] })}
            >
              <option value="cover">{t('layoutOptions.fitCover')}</option>
              <option value="contain">{t('layoutOptions.fitContain')}</option>
            </Select>
          )}
        </Field>
        <Field label={t('layoutOptions.overflowLabel')}>
          {(a) => (
            <Select
              {...a}
              value={o.overflow}
              onChange={(ev) => onChange({ overflow: ev.target.value as GridOptions['overflow'] })}
            >
              {GRID_OVERFLOWS.map((v) => (
                <option key={v} value={v}>
                  {OVERFLOW_LABELS[v]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        {o.overflow === 'paginate' && (
          <NumberField
            label={t('layoutOptions.pageDuration')}
            value={msToSec(o.pageDurationMs)}
            min={1}
            max={3600}
            step={0.5}
            onChange={(v) => onChange({ pageDurationMs: secToMs(v) })}
            error={e('pageDurationMs')}
          />
        )}
        <TransitionFields
          transition={o.transition}
          transitionMs={o.transitionMs}
          onChange={onChange}
        />
      </div>
      <p className="text-sm text-gray-500">
        {o.overflow === 'paginate'
          ? t('layoutOptions.gridPaginateHint', { count: o.columns * o.rows })
          : t('layoutOptions.gridRotateHint')}
      </p>
    </>
  );
}
