import {
  EASINGS,
  GRID_OVERFLOWS,
  SCROLL_DIRECTIONS,
  TRANSITION_LABELS,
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

const EASING_LABELS: Record<(typeof EASINGS)[number], string> = {
  linear: 'Lineare',
  ease: 'Morbida',
  'ease-in': 'Accelerata',
  'ease-out': 'Decelerata',
  'ease-in-out': 'Accelerata e decelerata',
};

const DIRECTION_LABELS: Record<(typeof SCROLL_DIRECTIONS)[number], string> = {
  up: "Verso l'alto",
  down: 'Verso il basso',
  left: 'Verso sinistra',
  right: 'Verso destra',
};

const OVERFLOW_LABELS: Record<(typeof GRID_OVERFLOWS)[number], string> = {
  paginate: 'Pagine a rotazione',
  'rotate-cells': 'Ogni cella ruota per conto suo',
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
      <Field label="Transizione">
        {(a) => (
          <Select
            {...a}
            value={transition}
            onChange={(e) =>
              onChange({ transition: e.target.value as SlideshowOptions['transition'] })
            }
          >
            {TRANSITIONS.map((t) => (
              <option key={t} value={t}>
                {TRANSITION_LABELS[t]}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label={`Durata transizione: ${msToSec(transitionMs)} s`}>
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
        <Field label="Andamento">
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
        <Field label="Ordine">
          {(a) => (
            <Select
              {...a}
              value={o.order}
              onChange={(e) => onChange({ order: e.target.value as SlideshowOptions['order'] })}
            >
              <option value="sequential">In sequenza</option>
              <option value="shuffle">Casuale</option>
            </Select>
          )}
        </Field>
      </div>
      <div className="flex flex-col gap-2">
        <Switch
          label="Effetto Ken Burns sulle immagini (zoom lento)"
          checked={o.kenBurns}
          onChange={(v) => onChange({ kenBurns: v })}
        />
        <Switch
          label="Barra di avanzamento"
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
        <Field label="Direzione">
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
          label="Velocità (pixel al secondo)"
          value={o.speed}
          min={5}
          max={2000}
          onChange={(speed) => onChange({ speed })}
          hint="Sulla risoluzione dello schermo: 60 è una lettura comoda."
          error={e('speed')}
        />
        <NumberField
          label="Spazio tra le slide (px)"
          value={o.gap}
          min={0}
          max={1000}
          onChange={(gap) => onChange({ gap })}
          error={e('gap')}
        />
        <NumberField
          label="Pausa su ogni slide (secondi)"
          value={msToSec(o.pauseOnEachMs)}
          min={0}
          max={600}
          step={0.5}
          onChange={(v) => onChange({ pauseOnEachMs: secToMs(v) })}
          hint="0 = scorrimento continuo. Con la pausa ogni slide si ferma all'inizio dell'area."
          error={e('pauseOnEachMs')}
        />
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-4">
        <Checkbox
          label="Dimensione fissa delle slide"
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
              aria-label="Dimensione delle slide in px"
            />
            px
          </label>
        )}
      </div>
      <p className="text-sm text-gray-500">
        {o.itemSize === 'fit'
          ? 'Ogni slide occupa tutta la larghezza (o altezza) mantenendo le sue proporzioni.'
          : 'Ogni slide ha la stessa altezza (o larghezza) indicata.'}{' '}
        Le durate delle slide contano solo con la pausa; i video sono muti.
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
          label="Colonne"
          value={o.columns}
          min={1}
          max={6}
          onChange={(columns) => onChange({ columns })}
          error={e('columns')}
        />
        <NumberField
          label="Righe"
          value={o.rows}
          min={1}
          max={6}
          onChange={(rows) => onChange({ rows })}
          error={e('rows')}
        />
        <NumberField
          label="Spazio tra le celle (px)"
          value={o.gap}
          min={0}
          max={400}
          onChange={(gap) => onChange({ gap })}
        />
        <NumberField
          label="Margine esterno (px)"
          value={o.padding}
          min={0}
          max={400}
          onChange={(padding) => onChange({ padding })}
        />
        <NumberField
          label="Raggio degli angoli (px)"
          value={o.cellRadius}
          min={0}
          max={400}
          onChange={(cellRadius) => onChange({ cellRadius })}
        />
        <Field label="Sfondo delle celle">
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
                label="Trasparente"
                checked={transparent}
                onChange={(ev) =>
                  onChange({ cellBackground: ev.target.checked ? 'transparent' : '#222222' })
                }
              />
            </div>
          )}
        </Field>
        <Field label="Adattamento di immagini e video">
          {(a) => (
            <Select
              {...a}
              value={o.fit}
              onChange={(ev) => onChange({ fit: ev.target.value as GridOptions['fit'] })}
            >
              <option value="cover">Riempi la cella (ritaglia)</option>
              <option value="contain">Adatta alla cella (bande)</option>
            </Select>
          )}
        </Field>
        <Field label="Con più slide che celle">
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
            label="Durata di ogni pagina (secondi)"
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
          ? `Le slide si dividono in pagine da ${o.columns * o.rows}.`
          : 'La slide n va nella cella n modulo il numero di celle; ogni cella usa le durate delle sue slide, con cambi sfalsati.'}
      </p>
    </>
  );
}
