import {
  ORIENTATION_LABELS,
  ORIENTATIONS,
  RESOLUTION_PRESETS,
  type Orientation,
} from '@lookatme/shared';
import { useChannelOptions, type ScreenFormValues } from './screenMeta.js';
import { Check, Copy } from 'lucide-react';
import QRCode from 'qrcode';
import { useEffect, useState } from 'react';
import { cn } from '../../../lib/cn.js';
import { Button } from '../../../ui/Button.js';
import { Field, Input, Select } from '../../../ui/Form.js';

export function StatusDot({ online, className }: { online: boolean; className?: string }) {
  return (
    <span className={cn('inline-flex items-center gap-1.5 whitespace-nowrap', className)}>
      <span className={cn('relative flex size-2.5')}>
        {online && (
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-success opacity-60" />
        )}
        <span
          className={cn(
            'relative inline-flex size-2.5 rounded-full',
            online ? 'bg-success' : 'bg-danger',
          )}
        />
      </span>
      <span className={online ? 'text-success' : 'text-danger'}>
        {online ? 'Online' : 'Offline'}
      </span>
    </span>
  );
}

/** Campi del form di uno schermo (creazione e modifica). */
export function ScreenFields({
  values,
  onChange,
  errors,
  onNameChange,
}: {
  values: ScreenFormValues;
  onChange: (p: Partial<ScreenFormValues>) => void;
  errors: Record<string, string>;
  onNameChange?: (name: string) => void;
}) {
  const channels = useChannelOptions();
  const preset = RESOLUTION_PRESETS.find(
    (p) => p.width === values.width && p.height === values.height,
  );
  return (
    <>
      <div className="grid gap-x-4 sm:grid-cols-2">
        <Field label="Nome" required error={errors.name}>
          {(a) => (
            <Input
              {...a}
              value={values.name}
              onChange={(e) =>
                onNameChange ? onNameChange(e.target.value) : onChange({ name: e.target.value })
              }
            />
          )}
        </Field>
        <Field label="Slug" required error={errors.slug}>
          {(a) => (
            <Input
              {...a}
              value={values.slug}
              onChange={(e) => onChange({ slug: e.target.value })}
              className="font-mono text-sm"
            />
          )}
        </Field>
      </div>
      <Field label="Posizione" hint="Es. “Reception piano terra”.">
        {(a) => (
          <Input
            {...a}
            value={values.location}
            onChange={(e) => onChange({ location: e.target.value })}
          />
        )}
      </Field>
      <Field
        label="Canale predefinito"
        error={errors.defaultChannelId}
        hint="In onda quando non c'è una programmazione attiva."
      >
        {(a) => (
          <Select
            {...a}
            value={values.defaultChannelId ?? ''}
            onChange={(e) =>
              onChange({ defaultChannelId: e.target.value ? Number(e.target.value) : null })
            }
          >
            <option value="">Nessuno</option>
            {(channels.data?.items ?? []).map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <div className="grid gap-x-4 sm:grid-cols-3">
        <Field label="Risoluzione" className="sm:col-span-1">
          {(a) => (
            <Select
              {...a}
              value={preset ? `${preset.width}x${preset.height}` : 'custom'}
              onChange={(e) => {
                if (e.target.value === 'custom') return;
                const [w, h] = e.target.value.split('x').map(Number) as [number, number];
                onChange({ width: w, height: h });
              }}
            >
              {RESOLUTION_PRESETS.map((p) => (
                <option key={p.label} value={`${p.width}x${p.height}`}>
                  {p.label}
                </option>
              ))}
              <option value="custom">Personalizzata</option>
            </Select>
          )}
        </Field>
        <Field label="Larghezza (px)" error={errors.width}>
          {(a) => (
            <Input
              {...a}
              type="number"
              value={values.width}
              onChange={(e) => onChange({ width: Number(e.target.value) })}
            />
          )}
        </Field>
        <Field label="Altezza (px)" error={errors.height}>
          {(a) => (
            <Input
              {...a}
              type="number"
              value={values.height}
              onChange={(e) => onChange({ height: Number(e.target.value) })}
            />
          )}
        </Field>
      </div>
      <Field
        label="Rotazione del contenuto"
        hint="Per i monitor montati in verticale che non possono ruotare l'immagine dalle impostazioni del dispositivo."
        className="mb-0"
      >
        {(a) => (
          <Select
            {...a}
            value={values.orientation}
            onChange={(e) => onChange({ orientation: e.target.value as Orientation })}
          >
            {ORIENTATIONS.map((o) => (
              <option key={o} value={o}>
                {ORIENTATION_LABELS[o]}
              </option>
            ))}
          </Select>
        )}
      </Field>
    </>
  );
}

export function CopyButton({ text, label = 'Copia' }: { text: string; label?: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      size="sm"
      variant="light"
      icon={copied ? Check : Copy}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // clipboard non disponibile: si copia a mano dal campo
        }
      }}
    >
      {copied ? 'Copiato' : label}
    </Button>
  );
}

export function QrCode({ value, size = 160 }: { value: string; size?: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let cancelled = false;
    QRCode.toDataURL(value, {
      width: size * 2,
      margin: 1,
      color: { dark: '#3a3b45', light: '#ffffff' },
    }).then(
      (url) => !cancelled && setSrc(url),
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [value, size]);
  return src ? (
    <img
      src={src}
      alt="QR code dell'indirizzo dello schermo"
      width={size}
      height={size}
      className="rounded border border-border"
    />
  ) : (
    <div style={{ width: size, height: size }} className="rounded bg-gray-100" />
  );
}
