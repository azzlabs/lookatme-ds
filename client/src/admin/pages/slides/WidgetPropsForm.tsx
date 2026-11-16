import {
  epochToZonedInput,
  listTimeZones,
  WIDGET_SCHEMAS,
  zonedDateTimeToEpoch,
  type GeoLocation,
  type WidgetId,
} from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import { MapPin, RefreshCw, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { z } from 'zod';
import { apiFetch } from '../../../lib/api.js';
import { useTimezone } from '../../../lib/auth.js';
import { errorMessage } from '../../../lib/forms.js';
import { Button } from '../../../ui/Button.js';
import { Checkbox, Field, Input, Select, Switch, Textarea } from '../../../ui/Form.js';
import { Spinner } from '../../../ui/Spinner.js';

/** Proprietà del JSON Schema generato da zod, con i metadati di widgets.ts. */
interface PropSchema {
  type?: string;
  title?: string;
  description?: string;
  default?: unknown;
  enum?: string[];
  options?: Record<string, string>;
  ui?: string;
  group?: string;
  showIf?: Record<string, unknown[]>;
  minimum?: number;
  maximum?: number;
  items?: PropSchema;
  anyOf?: PropSchema[];
}

/** Il tipo "vero" di un campo nullable (anyOf [T, null]). */
const baseOf = (s: PropSchema): PropSchema => {
  const inner = s.anyOf?.find((x) => x.type !== 'null');
  return inner ? { ...inner, ...s, anyOf: undefined, type: inner.type } : s;
};

const schemaCache = new Map<WidgetId, [string, PropSchema][]>();
function fieldsOf(widget: WidgetId): [string, PropSchema][] {
  let f = schemaCache.get(widget);
  if (!f) {
    const json = z.toJSONSchema(WIDGET_SCHEMAS[widget], { io: 'input' }) as {
      properties: Record<string, PropSchema>;
    };
    f = Object.entries(json.properties).map(([k, v]) => [k, baseOf(v)]);
    schemaCache.set(widget, f);
  }
  return f;
}

type Props = Record<string, unknown>;

/**
 * Form delle proprietà di un widget, generato dallo schema condiviso
 * (vedi specs/10-widget.md#form-delle-proprieta).
 */
export function WidgetPropsForm({
  widget,
  value,
  onChange,
  errors,
  errorPrefix = 'config.props.',
}: {
  widget: WidgetId;
  value: Props;
  onChange: (props: Props) => void;
  errors: Record<string, string>;
  /** Prefisso delle chiavi di errore del server (es. dentro un livello di composizione). */
  errorPrefix?: string;
}) {
  const fields = fieldsOf(widget);
  const visible = fields.filter(
    ([, s]) =>
      s.ui !== 'hidden' &&
      (!s.showIf || Object.entries(s.showIf).every(([k, vals]) => vals.includes(value[k]))),
  );
  const main = visible.filter(([, s]) => !s.group);
  const style = visible.filter(([, s]) => s.group === 'Stile');
  const set = (key: string, v: unknown) => onChange({ ...value, [key]: v });

  const render = ([key, s]: [string, PropSchema]) => (
    <PropField
      key={key}
      name={key}
      schema={s}
      value={value[key]}
      props={value}
      error={errors[`${errorPrefix}${key}`]}
      onChange={(v) => set(key, v)}
    />
  );

  return (
    <>
      {main.map(render)}
      {style.length > 0 && (
        <details className="mb-4 rounded-default border border-border" open={false}>
          <summary className="cursor-pointer px-3 py-2 font-bold text-gray-700 select-none">
            Stile
          </summary>
          <div className="grid gap-x-4 px-3 pt-3 sm:grid-cols-2">{style.map(render)}</div>
        </details>
      )}
    </>
  );
}

function PropField({
  name,
  schema: s,
  value,
  props,
  error,
  onChange,
}: {
  name: string;
  schema: PropSchema;
  value: unknown;
  props: Props;
  error?: string;
  onChange: (v: unknown) => void;
}) {
  const label = s.title ?? name;

  if (s.type === 'boolean') {
    return (
      <div className="mb-4">
        <Switch label={label} checked={!!value} onChange={onChange} />
      </div>
    );
  }

  switch (s.ui) {
    case 'color':
      return (
        <Field label={label} error={error}>
          {(a) => <ColorInput {...a} value={String(value)} onChange={onChange} />}
        </Field>
      );
    case 'colorOrTransparent': {
      const transparent = value === 'transparent';
      return (
        <Field label={label} error={error}>
          {(a) => (
            <div className="flex items-center gap-3">
              {!transparent && <ColorInput {...a} value={String(value)} onChange={onChange} />}
              <Checkbox
                label="Trasparente"
                checked={transparent}
                onChange={(e) => onChange(e.target.checked ? 'transparent' : '#000000')}
              />
            </div>
          )}
        </Field>
      );
    }
    case 'textarea':
      return (
        <Field label={label} error={error} hint={s.description}>
          {(a) => (
            <Textarea
              {...a}
              rows={4}
              value={String(value ?? '')}
              onChange={(e) => onChange(e.target.value)}
            />
          )}
        </Field>
      );
    case 'timezone':
      return (
        <Field label={label} error={error} hint={s.description}>
          {(a) => <TimezoneSelect {...a} value={value as string | null} onChange={onChange} />}
        </Field>
      );
    case 'datetime':
      return (
        <Field label={label} error={error} hint={s.description}>
          {(a) => <DateTimeInput {...a} value={value as string | null} onChange={onChange} />}
        </Field>
      );
    case 'location':
      return (
        <Field label={label} error={error} hint={s.description}>
          {(a) => <LocationInput {...a} value={value as GeoLocation | null} onChange={onChange} />}
        </Field>
      );
    case 'counter':
      return (
        <Field label={label} error={error} hint={s.description}>
          {(a) => <CounterSelect {...a} value={value as number | null} onChange={onChange} />}
        </Field>
      );
    case 'wpCategories':
      return (
        <Field label={label} error={error} hint={s.description}>
          {() => (
            <WpCategories
              site={String(props.siteUrl ?? '')}
              value={(value as number[]) ?? []}
              onChange={onChange}
            />
          )}
        </Field>
      );
    case 'scale': {
      const n = Number(value ?? 1);
      return (
        <Field label={`${label}: ${Math.round(n * 100)}%`} error={error}>
          {(a) => (
            <input
              {...a}
              type="range"
              min={(s.minimum ?? 0.25) * 100}
              max={(s.maximum ?? 4) * 100}
              step={5}
              value={Math.round(n * 100)}
              onChange={(e) => onChange(Number(e.target.value) / 100)}
              className="w-full accent-primary"
            />
          )}
        </Field>
      );
    }
  }

  if (s.type === 'array' && s.items?.enum) {
    const list = (value as string[]) ?? [];
    return (
      <Field label={label} error={error} hint={s.description}>
        {() => (
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {s.items!.enum!.map((opt) => (
              <Checkbox
                key={opt}
                label={s.options?.[opt] ?? opt}
                checked={list.includes(opt)}
                onChange={(e) =>
                  onChange(
                    e.target.checked
                      ? s.items!.enum!.filter((o) => o === opt || list.includes(o))
                      : list.filter((o) => o !== opt),
                  )
                }
              />
            ))}
          </div>
        )}
      </Field>
    );
  }

  if (s.enum) {
    return (
      <Field label={label} error={error} hint={s.description}>
        {(a) => (
          <Select {...a} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {s.enum!.map((opt) => (
              <option key={opt} value={opt}>
                {s.options?.[opt] ?? opt}
              </option>
            ))}
          </Select>
        )}
      </Field>
    );
  }

  if (s.type === 'number' || s.type === 'integer') {
    return (
      <Field label={label} error={error} hint={s.description}>
        {(a) => (
          <Input
            {...a}
            type="number"
            min={s.minimum}
            max={s.maximum}
            step={s.type === 'integer' ? 1 : 'any'}
            value={value === undefined || value === null ? '' : String(value)}
            onChange={(e) => onChange(e.target.value === '' ? s.default : Number(e.target.value))}
            className="max-w-40"
          />
        )}
      </Field>
    );
  }

  return (
    <Field label={label} error={error} hint={s.description}>
      {(a) => (
        <Input
          {...a}
          type={s.ui === 'url' ? 'url' : 'text'}
          placeholder={s.ui === 'url' ? 'https://…' : undefined}
          value={String(value ?? '')}
          onChange={(e) => onChange(s.ui === 'url' ? e.target.value.trim() : e.target.value)}
        />
      )}
    </Field>
  );
}

// ── Controlli speciali ──────────────────────────────────────────────────────

interface ControlProps<T> {
  id: string;
  value: T;
  onChange: (v: T) => void;
}

function ColorInput({ id, value, onChange }: ControlProps<string>) {
  return (
    <div className="flex items-center gap-2">
      <input
        id={id}
        type="color"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
      />
      <span className="font-mono text-sm">{value}</span>
    </div>
  );
}

function TimezoneSelect({ id, value, onChange }: ControlProps<string | null>) {
  const zones = useMemo(() => listTimeZones(), []);
  const global = useTimezone();
  return (
    <Select id={id} value={value ?? ''} onChange={(e) => onChange(e.target.value || null)}>
      <option value="">Fuso globale ({global})</option>
      {zones.map((z) => (
        <option key={z} value={z}>
          {z}
        </option>
      ))}
    </Select>
  );
}

/** Data e ora nel fuso globale, salvate come istante ISO. */
function DateTimeInput({ id, value, onChange }: ControlProps<string | null>) {
  const tz = useTimezone();
  const local = value ? epochToZonedInput(Date.parse(value), tz) : '';
  return (
    <Input
      id={id}
      type="datetime-local"
      value={local}
      onChange={(e) => {
        const epoch = e.target.value ? zonedDateTimeToEpoch(e.target.value, tz) : null;
        onChange(epoch === null || Number.isNaN(epoch) ? null : new Date(epoch).toISOString());
      }}
      className="max-w-64"
    />
  );
}

function LocationInput({ id, value, onChange }: ControlProps<GeoLocation | null>) {
  const [q, setQ] = useState('');
  const [search, setSearch] = useState<string | null>(null);
  const results = useQuery({
    queryKey: ['geocode', search],
    queryFn: () => apiFetch<GeoLocation[]>(`/api/widgets/geocode?q=${encodeURIComponent(search!)}`),
    enabled: !!search,
    staleTime: Infinity,
  });
  const run = () => q.trim().length >= 2 && setSearch(q.trim());

  return (
    <div>
      {value && (
        <p className="mb-2 flex items-center gap-1.5 text-sm">
          <MapPin className="size-4 text-primary" aria-hidden />
          <strong>{value.name}</strong>
          <span className="text-gray-500">
            ({value.lat.toFixed(2)}, {value.lon.toFixed(2)})
          </span>
        </p>
      )}
      <div className="flex gap-2">
        <Input
          id={id}
          placeholder="Cerca una città…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              run();
            }
          }}
        />
        <Button variant="primary" icon={Search} onClick={run} aria-label="Cerca" />
      </div>
      {search && (
        <div className="mt-2 rounded-default border border-border">
          {results.isFetching ? (
            <div className="p-3">
              <Spinner />
            </div>
          ) : results.error ? (
            <p className="p-3 text-sm text-danger">{errorMessage(results.error)}</p>
          ) : !results.data?.length ? (
            <p className="p-3 text-sm text-gray-500">Nessuna località trovata.</p>
          ) : (
            <ul className="max-h-56 overflow-y-auto">
              {results.data.map((r) => (
                <li key={`${r.lat},${r.lon}`}>
                  <button
                    type="button"
                    className="w-full px-3 py-1.5 text-left text-sm hover:bg-gray-100"
                    onClick={() => {
                      onChange(r);
                      setSearch(null);
                      setQ('');
                    }}
                  >
                    {r.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function WpCategories({
  site,
  value,
  onChange,
}: {
  site: string;
  value: number[];
  onChange: (v: number[]) => void;
}) {
  const valid = /^https?:\/\/[^/]+/i.test(site);
  const cats = useQuery({
    queryKey: ['wp-categories', site],
    queryFn: () =>
      apiFetch<{ id: number; name: string; count: number }[]>(
        `/api/widgets/wordpress/categories?site=${encodeURIComponent(site)}`,
      ),
    enabled: valid,
    staleTime: 10 * 60_000,
    retry: false,
  });
  if (!valid) return <p className="text-sm text-gray-500">Inserisci prima l'indirizzo del sito.</p>;
  if (cats.isPending) return <Spinner />;
  if (cats.error) {
    return (
      <p className="flex items-center gap-2 text-sm text-danger">
        {errorMessage(cats.error)}
        <Button size="sm" variant="light" icon={RefreshCw} onClick={() => void cats.refetch()}>
          Riprova
        </Button>
      </p>
    );
  }
  if (!cats.data.length) return <p className="text-sm text-gray-500">Nessuna categoria.</p>;
  return (
    <div className="grid max-h-48 gap-1 overflow-y-auto rounded-default border border-border p-2 sm:grid-cols-2">
      {cats.data.map((c) => (
        <Checkbox
          key={c.id}
          label={
            <>
              {c.name} <span className="text-gray-400">({c.count})</span>
            </>
          }
          checked={value.includes(c.id)}
          onChange={(e) =>
            onChange(e.target.checked ? [...value, c.id] : value.filter((x) => x !== c.id))
          }
        />
      ))}
    </div>
  );
}

/** Scelta del contatore (Gestione → Contatori). */
function CounterSelect({ id, value, onChange }: ControlProps<number | null>) {
  const list = useQuery({
    queryKey: ['counters', 'options'],
    queryFn: () =>
      apiFetch<{ items: { id: number; name: string; value: number }[] }>(
        '/api/counters?pageSize=100&sort=name&order=asc',
      ),
  });
  if (list.isPending) return <Spinner />;
  if (list.error) return <p className="text-sm text-danger">{errorMessage(list.error)}</p>;
  if (!list.data.items.length) {
    return (
      <p className="text-sm text-gray-500">
        Nessun contatore: crealo in{' '}
        <a
          href="/admin/counters"
          target="_blank"
          rel="noreferrer"
          className="text-primary hover:underline"
        >
          Gestione → Contatori
        </a>
        .
      </p>
    );
  }
  return (
    <Select
      id={id}
      value={value ?? ''}
      onChange={(e) => onChange(e.target.value ? Number(e.target.value) : null)}
    >
      <option value="">Scegli un contatore…</option>
      {list.data.items.map((c) => (
        <option key={c.id} value={c.id}>
          {c.name} (ora {c.value})
        </option>
      ))}
    </Select>
  );
}
