import {
  DEFAULT_DURATION_MS,
  FIT_LABELS,
  FITS,
  frameConfigSchema,
  imageConfigSchema,
  SLIDE_TYPE_LABELS,
  SLIDE_TYPES,
  slideInputSchema,
  videoConfigSchema,
  defaultWidgetConfig,
  WIDGET_IDS,
  WIDGET_LABELS,
  type WidgetId,
  type FrameConfig,
  type ImageConfig,
  type MediaDto,
  type RenderMediaDto,
  type SlideDetailDto,
  type SlideInput,
  type SlideType,
  type VideoConfig,
} from '@lookatme/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  CircleCheck,
  Copy,
  Monitor,
  Save,
  ShieldAlert,
  Smartphone,
  Trash2,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, Navigate, useBlocker, useNavigate, useParams } from 'react-router';
import { ApiClientError, apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import { ScaledStage } from '../../../render/ScaledStage.js';
import { SlideRenderer } from '../../../render/SlideRenderer.js';
import { RenderEnvProvider } from '../../../render/widgets/context.js';
import { WIDGETS } from '../../../render/widgets/registry.js';
import { Button, ButtonLink } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert, PageHeading } from '../../../ui/Feedback.js';
import { Field, Input, Select, Switch } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { TagInput, toTagRefs, type TagChoice } from '../../../ui/Tags.js';
import { useToast } from '../../../ui/Toast.js';
import { MediaPicker } from '../media/MediaPicker.js';
import { msToSec, secToMs } from './slideMeta.js';
import { WidgetPropsForm } from './WidgetPropsForm.js';

const POSITIONS = [
  ['center', 'Centro'],
  ['top', 'Alto'],
  ['bottom', 'Basso'],
  ['left', 'Sinistra'],
  ['right', 'Destra'],
  ['top left', 'Alto a sinistra'],
  ['top right', 'Alto a destra'],
  ['bottom left', 'Basso a sinistra'],
  ['bottom right', 'Basso a destra'],
] as const;

type AnyConfig = Partial<ImageConfig & VideoConfig & FrameConfig> & {
  widget?: WidgetId;
  props?: Record<string, unknown>;
};

interface FormState {
  name: string;
  type: SlideType;
  config: AnyConfig;
  durationSec: number;
  tags: TagChoice[];
}

function defaultConfig(type: SlideType): AnyConfig {
  switch (type) {
    case 'image':
      return imageConfigSchema.partial({ mediaId: true }).parse({});
    case 'video':
      return videoConfigSchema.partial({ mediaId: true }).parse({});
    case 'frame':
      return { ...frameConfigSchema.partial({ url: true }).parse({}), url: '' };
    case 'widget':
      return defaultWidgetConfig('clock') as AnyConfig;
  }
}

/** Errori zod → `{ "config.mediaId": "messaggio" }`. */
function issuesToErrors(
  issues: { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const i of issues) {
    const key = i.path.map(String).join('.');
    out[key] ??= i.message;
  }
  return out;
}

export function SlideEditorPage() {
  const { id, type } = useParams();
  const editing = id !== undefined;
  const slideId = editing ? Number(id) : null;

  const query = useQuery({
    queryKey: ['slide', slideId],
    queryFn: () => apiFetch<SlideDetailDto>(`/api/slides/${slideId}`),
    enabled: editing,
  });

  if (!editing && !SLIDE_TYPES.includes(type as SlideType))
    return <Navigate to="/admin/slides" replace />;
  if (editing && query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (editing && query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;

  const detail = query.data;
  const initial: FormState = detail
    ? {
        name: detail.name,
        type: detail.type,
        config: detail.config as AnyConfig,
        durationSec: msToSec(detail.defaultDurationMs),
        tags: detail.tags.map((t) => ({ id: t.id, name: t.name, color: t.color })),
      }
    : {
        name: '',
        type: type as SlideType,
        config: defaultConfig(type as SlideType),
        durationSec: msToSec(DEFAULT_DURATION_MS),
        tags: [],
      };

  return (
    <SlideEditor
      key={detail?.updatedAt ?? 'new'}
      slideId={slideId}
      initial={initial}
      initialMedia={Object.fromEntries((detail?.media ?? []).map((m) => [m.id, m]))}
      usedBy={detail?.usedBy ?? []}
    />
  );
}

function SlideEditor({
  slideId,
  initial,
  initialMedia,
  usedBy,
}: {
  slideId: number | null;
  initial: FormState;
  initialMedia: Record<number, RenderMediaDto>;
  usedBy: SlideDetailDto['usedBy'];
}) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const canEdit = useCan('editor');

  const [form, setForm] = useState<FormState>(initial);
  const [media, setMedia] = useState(initialMedia);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [pickerOpen, setPickerOpen] = useState(false);
  const [portrait, setPortrait] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const timezone = useTimezone();
  const env = useMemo(() => ({ now: Date.now, timezone }), [timezone]);

  const update = (patch: Partial<FormState>) => {
    setForm((f) => ({ ...f, ...patch }));
    setDirty(true);
  };
  const setConfig = (patch: AnyConfig) => update({ config: { ...form.config, ...patch } });

  const blocker = useBlocker(dirty && !leaving);

  const save = useMutation({
    mutationFn: (body: SlideInput) =>
      slideId
        ? apiFetch<SlideDetailDto>(`/api/slides/${slideId}`, { method: 'PUT', body })
        : apiFetch<SlideDetailDto>('/api/slides', { method: 'POST', body }),
    onSuccess: (saved) => {
      setDirty(false);
      setLeaving(true);
      toast.success(slideId ? 'Slide salvata' : 'Slide creata');
      void qc.invalidateQueries({ queryKey: ['slides'] });
      qc.setQueryData(['slide', saved.id], saved);
      if (!slideId) void navigate(`/admin/slides/${saved.id}`, { replace: true });
      else setLeaving(false);
    },
    onError: (err) => {
      const details = (err as { details?: unknown }).details;
      if (details && typeof details === 'object' && !Array.isArray(details)) {
        setErrors(
          Object.fromEntries(
            Object.entries(details as Record<string, unknown>).map(([k, v]) => [
              k,
              Array.isArray(v) ? String(v[0]) : String(v),
            ]),
          ),
        );
      }
      toast.error(errorMessage(err));
    },
  });

  const remove = useMutation({
    mutationFn: (force: boolean) =>
      apiFetch<void>(`/api/slides/${slideId}${force ? '?force=true' : ''}`, { method: 'DELETE' }),
    onSuccess: () => {
      setLeaving(true);
      toast.success('Slide eliminata');
      void qc.invalidateQueries({ queryKey: ['slides'] });
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate('/admin/slides', { replace: true });
    },
    onError: async (err) => {
      if (err instanceof ApiClientError && err.code === 'IN_USE') {
        const names = usedBy.map((u) => u.name).join(', ');
        const ok = await confirm({
          title: 'La slide è usata nei canali',
          message: `È presente in: ${names}. Vuoi toglierla dai canali ed eliminarla?`,
          confirmLabel: 'Togli ed elimina',
          variant: 'danger',
        });
        if (ok) remove.mutate(true);
        return;
      }
      toast.error(errorMessage(err));
    },
  });

  const duplicate = useMutation({
    mutationFn: () =>
      apiFetch<SlideDetailDto>(`/api/slides/${slideId}/duplicate`, { method: 'POST' }),
    onSuccess: (copy) => {
      toast.success('Slide duplicata');
      void qc.invalidateQueries({ queryKey: ['slides'] });
      void navigate(`/admin/slides/${copy.id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const onSubmit = () => {
    const body = {
      name: form.name,
      type: form.type,
      config: form.config,
      defaultDurationMs: secToMs(form.durationSec),
      ...toTagRefs(form.tags),
    };
    const parsed = slideInputSchema.safeParse(body);
    if (!parsed.success) {
      setErrors(issuesToErrors(parsed.error.issues));
      toast.error('Controlla i campi evidenziati');
      return;
    }
    setErrors({});
    save.mutate(body as SlideInput);
  };

  const pickMedia = (m: MediaDto) => {
    setMedia((prev) => ({
      ...prev,
      [m.id]: {
        id: m.id,
        kind: m.kind,
        url: m.url,
        width: m.width,
        height: m.height,
        durationMs: m.durationMs,
      },
    }));
    const patch: Partial<FormState> = { config: { ...form.config, mediaId: m.id } };
    if (!form.name.trim()) patch.name = m.originalName.replace(/\.[^.]+$/, '');
    if (form.type === 'video' && m.durationMs && form.config.playUntilEnd)
      patch.durationSec = msToSec(m.durationMs);
    update(patch);
  };

  const c = form.config;
  const selectedMedia = c.mediaId ? media[c.mediaId] : undefined;
  const previewReady =
    form.type === 'widget' ||
    (form.type === 'frame' ? frameConfigSchema.safeParse(c).success : !!selectedMedia);

  /** Cambio di widget: proprietà predefinite (e nome, se era quello automatico). */
  const pickWidget = (w: WidgetId) => {
    if (w === c.widget) return;
    const auto = !form.name.trim() || (c.widget && form.name === WIDGET_LABELS[c.widget].name);
    update({
      config: defaultWidgetConfig(w) as AnyConfig,
      ...(auto ? { name: WIDGET_LABELS[w].name } : {}),
    });
  };

  return (
    <>
      <PageHeading
        title={slideId ? form.name || 'Slide' : `Nuova slide — ${SLIDE_TYPE_LABELS[form.type]}`}
        actions={
          <>
            <ButtonLink to="/admin/slides" variant="light" icon={ArrowLeft}>
              Libreria
            </ButtonLink>
            {slideId && canEdit && (
              <>
                <Button
                  variant="light"
                  icon={Copy}
                  loading={duplicate.isPending}
                  onClick={() => duplicate.mutate()}
                >
                  Duplica
                </Button>
                <Button
                  variant="danger"
                  icon={Trash2}
                  loading={remove.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: 'Eliminare la slide?',
                        message: `"${form.name}" verrà eliminata definitivamente. Il media resta nella libreria.`,
                        confirmLabel: 'Elimina',
                        variant: 'danger',
                      })
                    )
                      remove.mutate(false);
                  }}
                >
                  Elimina
                </Button>
              </>
            )}
            {canEdit && (
              <Button variant="info" icon={Save} split loading={save.isPending} onClick={onSubmit}>
                Salva
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <Card>
            <CardHeader title="Contenuto" />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <Field label="Nome" required error={errors.name}>
                  {(a) => (
                    <Input
                      {...a}
                      value={form.name}
                      onChange={(e) => update({ name: e.target.value })}
                    />
                  )}
                </Field>

                {(form.type === 'image' || form.type === 'video') && (
                  <>
                    <Field
                      label={form.type === 'image' ? 'Immagine' : 'Video'}
                      required
                      error={errors['config.mediaId']}
                    >
                      {() => (
                        <div className="flex items-center gap-3">
                          <div className="h-20 w-32 shrink-0 overflow-hidden rounded-default border border-border bg-gray-100">
                            {selectedMedia &&
                              (selectedMedia.kind === 'image' ? (
                                <img
                                  src={selectedMedia.url}
                                  alt=""
                                  className="h-full w-full object-contain"
                                />
                              ) : (
                                <video
                                  src={selectedMedia.url}
                                  muted
                                  className="h-full w-full object-contain"
                                />
                              ))}
                          </div>
                          <div className="text-sm">
                            {selectedMedia ? (
                              <p className="mb-2 text-gray-500">
                                {selectedMedia.width && selectedMedia.height
                                  ? `${selectedMedia.width} × ${selectedMedia.height} px`
                                  : 'Dimensioni non disponibili'}
                              </p>
                            ) : (
                              <p className="mb-2 text-gray-500">Nessun file scelto</p>
                            )}
                            <Button size="sm" variant="primary" onClick={() => setPickerOpen(true)}>
                              {selectedMedia ? 'Cambia' : 'Scegli dalla libreria'}
                            </Button>
                          </div>
                        </div>
                      )}
                    </Field>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      <Field label="Adattamento" error={errors['config.fit']}>
                        {(a) => (
                          <Select
                            {...a}
                            value={c.fit}
                            onChange={(e) =>
                              setConfig({ fit: e.target.value as ImageConfig['fit'] })
                            }
                          >
                            {FITS.map((f) => (
                              <option key={f} value={f}>
                                {FIT_LABELS[f]}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field label="Posizione">
                        {(a) => (
                          <Select
                            {...a}
                            value={c.position}
                            onChange={(e) => setConfig({ position: e.target.value })}
                          >
                            {POSITIONS.map(([v, l]) => (
                              <option key={v} value={v}>
                                {l}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                    </div>
                    <Field
                      label="Colore di sfondo"
                      hint="Visibile ai lati quando l'adattamento lascia spazio libero."
                    >
                      {(a) => (
                        <div className="flex items-center gap-2">
                          <input
                            {...a}
                            type="color"
                            value={c.background}
                            onChange={(e) => setConfig({ background: e.target.value })}
                            className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
                          />
                          <span className="font-mono text-sm">{c.background}</span>
                        </div>
                      )}
                    </Field>
                  </>
                )}

                {form.type === 'video' && (
                  <div className="mb-4 flex flex-col gap-2">
                    <Switch
                      label="Riproduci fino alla fine (la durata della slide è quella del video)"
                      checked={!!c.playUntilEnd}
                      onChange={(v) => setConfig({ playUntilEnd: v })}
                    />
                    <Switch
                      label="Senza audio"
                      checked={!!c.muted}
                      onChange={(v) => setConfig({ muted: v })}
                    />
                    {!c.playUntilEnd && (
                      <Switch
                        label="Ripeti se la slide dura più del video"
                        checked={!!c.loop}
                        onChange={(v) => setConfig({ loop: v })}
                      />
                    )}
                    {selectedMedia && !selectedMedia.durationMs && c.playUntilEnd && (
                      <Alert tone="info" className="mt-2 mb-0">
                        La durata del video non è nota (ffmpeg non installato sul server): lo
                        schermo la scoprirà durante la riproduzione.
                      </Alert>
                    )}
                  </div>
                )}

                {form.type === 'frame' && (
                  <>
                    <Field
                      label="Indirizzo della pagina"
                      required
                      error={errors['config.url']}
                      hint="Alcuni siti impediscono di essere mostrati dentro altre pagine: in quel caso l'anteprima resta bianca."
                    >
                      {(a) => (
                        <div className="flex gap-2">
                          <Input
                            {...a}
                            type="url"
                            placeholder="https://…"
                            value={c.url ?? ''}
                            onChange={(e) => setConfig({ url: e.target.value.trim() })}
                          />
                          <FrameCheckButton url={c.url ?? ''} />
                        </div>
                      )}
                    </Field>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      <Field label={`Zoom: ${Math.round((c.zoom ?? 1) * 100)}%`}>
                        {(a) => (
                          <input
                            {...a}
                            type="range"
                            min={25}
                            max={200}
                            step={5}
                            value={Math.round((c.zoom ?? 1) * 100)}
                            onChange={(e) => setConfig({ zoom: Number(e.target.value) / 100 })}
                            className="w-full accent-primary"
                          />
                        )}
                      </Field>
                      <Field
                        label="Ricarica ogni (secondi)"
                        hint="0 = mai"
                        error={errors['config.refreshIntervalSec']}
                      >
                        {(a) => (
                          <Input
                            {...a}
                            type="number"
                            min={0}
                            value={c.refreshIntervalSec ?? 0}
                            onChange={(e) =>
                              setConfig({
                                refreshIntervalSec: Math.max(
                                  0,
                                  Math.round(Number(e.target.value) || 0),
                                ),
                              })
                            }
                          />
                        )}
                      </Field>
                    </div>
                    <div className="mb-4 flex flex-col gap-2">
                      <Switch
                        label="Sfondo trasparente"
                        checked={!!c.transparent}
                        onChange={(v) => setConfig({ transparent: v })}
                      />
                      <Switch
                        label="Consenti script (necessario per la maggior parte dei siti)"
                        checked={!!c.allowScripts}
                        onChange={(v) => setConfig({ allowScripts: v })}
                      />
                    </div>
                  </>
                )}

                {form.type === 'widget' && c.widget && (
                  <>
                    <Field label="Widget" error={errors['config.widget']}>
                      {() => (
                        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="radiogroup">
                          {WIDGET_IDS.map((w) => {
                            const Icon = WIDGETS[w].icon;
                            const selected = c.widget === w;
                            return (
                              <button
                                key={w}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                title={WIDGET_LABELS[w].description}
                                onClick={() => pickWidget(w)}
                                className={cn(
                                  'flex flex-col items-center gap-1 rounded-default border px-2 py-2.5 text-sm',
                                  selected
                                    ? 'border-primary bg-primary/10 font-bold text-primary'
                                    : 'border-border text-gray-600 hover:bg-gray-100',
                                )}
                              >
                                <Icon className="size-5" aria-hidden />
                                {WIDGET_LABELS[w].name}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Field>
                    <p className="-mt-2 mb-4 text-sm text-gray-500">
                      {WIDGET_LABELS[c.widget].description}
                    </p>
                    <WidgetPropsForm
                      key={c.widget}
                      widget={c.widget}
                      value={c.props ?? {}}
                      onChange={(props) => setConfig({ props })}
                      errors={errors}
                    />
                  </>
                )}

                <Field
                  label="Durata predefinita (secondi)"
                  error={errors.defaultDurationMs}
                  hint="Usata nei canali quando non indicano una durata specifica."
                >
                  {(a) => (
                    <Input
                      {...a}
                      type="number"
                      min={1}
                      step={0.5}
                      value={form.durationSec}
                      onChange={(e) => update({ durationSec: Number(e.target.value) })}
                      className="max-w-40"
                    />
                  )}
                </Field>
                <Field label="Tag" className="mb-0">
                  {(a) => (
                    <TagInput id={a.id} value={form.tags} onChange={(tags) => update({ tags })} />
                  )}
                </Field>
              </fieldset>
            </CardBody>
          </Card>
        </div>

        <div>
          <Card>
            <CardHeader
              title="Anteprima"
              actions={
                <div
                  className="flex rounded-default border border-border bg-white"
                  role="group"
                  aria-label="Orientamento"
                >
                  {[
                    { v: false, icon: Monitor, label: 'Orizzontale 16:9' },
                    { v: true, icon: Smartphone, label: 'Verticale 9:16' },
                  ].map(({ v, icon: Icon, label }) => (
                    <button
                      key={label}
                      type="button"
                      title={label}
                      aria-label={label}
                      aria-pressed={portrait === v}
                      onClick={() => setPortrait(v)}
                      className={cn(
                        'px-2 py-1',
                        portrait === v
                          ? 'bg-primary text-white'
                          : 'text-gray-500 hover:bg-gray-100',
                      )}
                    >
                      <Icon className="size-4" />
                    </button>
                  ))}
                </div>
              }
            />
            <CardBody>
              <ScaledStage
                width={portrait ? 1080 : 1920}
                height={portrait ? 1920 : 1080}
                className={cn(
                  'mx-auto w-full rounded-default',
                  portrait ? 'aspect-[9/16] max-h-[70vh]' : 'aspect-video',
                )}
              >
                {previewReady ? (
                  <RenderEnvProvider value={env}>
                    <SlideRenderer
                      key={`${form.type}-${c.mediaId ?? c.url ?? c.widget}`}
                      slide={{ id: 0, type: form.type, config: form.config as ImageConfig }}
                      media={media}
                      active
                      preview
                    />
                  </RenderEnvProvider>
                ) : (
                  <div className="flex h-full items-center justify-center text-5xl text-gray-500">
                    {form.type === 'frame' ? 'Inserisci un indirizzo' : 'Scegli un file'}
                  </div>
                )}
              </ScaledStage>
            </CardBody>
          </Card>
          {slideId && (
            <Card>
              <CardHeader title="Usata in" />
              <CardBody>
                {usedBy.length === 0 ? (
                  <p className="text-sm text-gray-500">Non è in nessun canale.</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {usedBy.map((u) => (
                      <li key={`${u.kind}-${u.id}`}>
                        <Link
                          to={`/admin/channels/${u.id}`}
                          className="text-primary hover:underline"
                        >
                          {u.name}
                        </Link>
                        {u.count > 1 && <span className="text-gray-500"> ({u.count} volte)</span>}
                      </li>
                    ))}
                  </ul>
                )}
              </CardBody>
            </Card>
          )}
        </div>
      </div>

      {(form.type === 'image' || form.type === 'video') && (
        <MediaPicker
          open={pickerOpen}
          kind={form.type}
          onClose={() => setPickerOpen(false)}
          onPick={pickMedia}
        />
      )}

      <Modal
        open={blocker.state === 'blocked'}
        onClose={() => blocker.reset?.()}
        title="Modifiche non salvate"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.reset?.()}>
              Resta qui
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              Esci senza salvare
            </Button>
          </>
        }
      >
        Hai modifiche non salvate a questa slide. Vuoi uscire comunque?
      </Modal>
    </>
  );
}

/** Verifica se la pagina si lascia mostrare dentro una slide (X-Frame-Options / CSP). */
function FrameCheckButton({ url }: { url: string }) {
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [loading, setLoading] = useState(false);
  const valid = /^https?:\/\/.+/i.test(url);
  const check = async () => {
    setLoading(true);
    try {
      const r = await apiFetch<{ reachable: boolean; embeddable: boolean; reason: string }>(
        `/api/widgets/check-frame?url=${encodeURIComponent(url)}`,
      );
      setResult({
        ok: r.reachable && r.embeddable,
        text: r.reachable && r.embeddable ? 'La pagina può essere mostrata.' : r.reason,
      });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setLoading(false);
    }
  };
  const Icon = result?.ok ? CircleCheck : ShieldAlert;
  return (
    <>
      <Button
        variant="light"
        loading={loading}
        disabled={!valid}
        onClick={() => void check()}
        title={result?.text}
      >
        Verifica
      </Button>
      {result && (
        <span
          role="status"
          title={result.text}
          className={cn('flex items-center', result.ok ? 'text-success' : 'text-warning')}
        >
          <Icon className="size-5" aria-label={result.text} />
        </span>
      )}
    </>
  );
}
