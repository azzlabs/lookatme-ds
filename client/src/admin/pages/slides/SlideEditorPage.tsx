import {
  DEFAULT_DURATION_MS,
  FITS,
  frameConfigSchema,
  imageConfigSchema,
  SLIDE_TYPES,
  slideInputSchema,
  videoConfigSchema,
  defaultWidgetConfig,
  WIDGET_IDS,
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
import { ArrowLeft, Copy, Monitor, Save, Smartphone, Trash2 } from 'lucide-react';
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
import { CompositionEditorPage } from './composition/CompositionEditorPage.js';
import { FrameCheckButton } from './FrameCheckButton.js';
import { msToSec, POSITIONS, secToMs } from './slideMeta.js';
import { WidgetPropsForm } from './WidgetPropsForm.js';
import { t } from '../../../lib/i18n.js';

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
    case 'composition':
      return {};
  }
}

/** zod errors → `{ "config.mediaId": "message" }`. */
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
  // Compositions have a dedicated full-page editor.
  if (detail?.type === 'composition' || (!editing && type === 'composition')) {
    return <CompositionEditorPage detail={detail ?? null} />;
  }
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
      toast.success(slideId ? t('slideEditor.saved') : t('slideEditor.created'));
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
      toast.success(t('slideEditor.deleted'));
      void qc.invalidateQueries({ queryKey: ['slides'] });
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate('/admin/slides', { replace: true });
    },
    onError: async (err) => {
      if (err instanceof ApiClientError && err.code === 'IN_USE') {
        const names = usedBy.map((u) => u.name).join(', ');
        const ok = await confirm({
          title: t('slideEditor.usedElsewhereTitle'),
          message: t('slideEditor.usedElsewhereMessage', { names }),
          confirmLabel: t('slideEditor.removeAndDelete'),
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
      toast.success(t('slideEditor.duplicated'));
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
      toast.error(t('channelEditor.checkFields'));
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

  /** Widget change: default properties (and name, if it was the automatic one). */
  const pickWidget = (w: WidgetId) => {
    if (w === c.widget) return;
    const auto = !form.name.trim() || (c.widget && form.name === t(`widgets.${c.widget}.name`));
    update({
      config: defaultWidgetConfig(w) as AnyConfig,
      ...(auto ? { name: t(`widgets.${w}.name`) } : {}),
    });
  };

  return (
    <>
      <PageHeading
        title={
          slideId
            ? form.name || t('slideEditor.slide')
            : t('slideEditor.newTitle', { type: t(`slideTypes.${form.type}`) })
        }
        actions={
          <>
            <ButtonLink to="/admin/slides" variant="light" icon={ArrowLeft}>
              {t('slideEditor.library')}
            </ButtonLink>
            {slideId && canEdit && (
              <>
                <Button
                  variant="light"
                  icon={Copy}
                  loading={duplicate.isPending}
                  onClick={() => duplicate.mutate()}
                >
                  {t('common.duplicate')}
                </Button>
                <Button
                  variant="danger"
                  icon={Trash2}
                  loading={remove.isPending}
                  onClick={async () => {
                    if (
                      await confirm({
                        title: t('slideEditor.deleteTitle'),
                        message: t('slideEditor.deleteMessage', { name: form.name }),
                        confirmLabel: t('common.delete'),
                        variant: 'danger',
                      })
                    )
                      remove.mutate(false);
                  }}
                >
                  {t('common.delete')}
                </Button>
              </>
            )}
            {canEdit && (
              <Button variant="info" icon={Save} split loading={save.isPending} onClick={onSubmit}>
                {t('common.save')}
              </Button>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <div>
          <Card>
            <CardHeader title={t('slideEditor.content')} />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <Field label={t('fields.name')} required error={errors.name}>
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
                      label={form.type === 'image' ? t('slideTypes.image') : t('slideTypes.video')}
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
                                  : t('slideEditor.dimensionsNotAvailable')}
                              </p>
                            ) : (
                              <p className="mb-2 text-gray-500">{t('slideEditor.noFileChosen')}</p>
                            )}
                            <Button size="sm" variant="primary" onClick={() => setPickerOpen(true)}>
                              {selectedMedia
                                ? t('importsPage.change')
                                : t('slideEditor.chooseFromLibrary')}
                            </Button>
                          </div>
                        </div>
                      )}
                    </Field>
                    <div className="grid gap-x-4 sm:grid-cols-2">
                      <Field label={t('widgetFields.fit')} error={errors['config.fit']}>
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
                                {t(`fits.${f}`)}
                              </option>
                            ))}
                          </Select>
                        )}
                      </Field>
                      <Field label={t('positions.label')}>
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
                      label={t('importsPage.backgroundColor')}
                      hint={t('slideEditor.backgroundHint')}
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
                      label={t('slideEditor.playUntilEnd')}
                      checked={!!c.playUntilEnd}
                      onChange={(v) => setConfig({ playUntilEnd: v })}
                    />
                    <Switch
                      label={t('slideEditor.muted')}
                      checked={!!c.muted}
                      onChange={(v) => setConfig({ muted: v })}
                    />
                    {!c.playUntilEnd && (
                      <Switch
                        label={t('slideEditor.loop')}
                        checked={!!c.loop}
                        onChange={(v) => setConfig({ loop: v })}
                      />
                    )}
                    {selectedMedia && !selectedMedia.durationMs && c.playUntilEnd && (
                      <Alert tone="info" className="mt-2 mb-0">
                        {t('slideEditor.unknownDuration')}
                      </Alert>
                    )}
                  </div>
                )}

                {form.type === 'frame' && (
                  <>
                    <Field
                      label={t('slideEditor.pageUrl')}
                      required
                      error={errors['config.url']}
                      hint={t('slideEditor.pageUrlHint')}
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
                        label={t('slideEditor.reloadEvery')}
                        hint={t('slideEditor.never')}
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
                        label={t('slideEditor.transparent')}
                        checked={!!c.transparent}
                        onChange={(v) => setConfig({ transparent: v })}
                      />
                      <Switch
                        label={t('slideEditor.allowScripts')}
                        checked={!!c.allowScripts}
                        onChange={(v) => setConfig({ allowScripts: v })}
                      />
                    </div>
                  </>
                )}

                {form.type === 'widget' && c.widget && (
                  <>
                    <Field label={t('slideEditor.widget')} error={errors['config.widget']}>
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
                                title={t(`widgets.${w}.description`)}
                                onClick={() => pickWidget(w)}
                                className={cn(
                                  'flex flex-col items-center gap-1 rounded-default border px-2 py-2.5 text-sm',
                                  selected
                                    ? 'border-primary bg-primary/10 font-bold text-primary'
                                    : 'border-border text-gray-600 hover:bg-gray-100',
                                )}
                              >
                                <Icon className="size-5" aria-hidden />
                                {t(`widgets.${w}.name`)}
                              </button>
                            );
                          })}
                        </div>
                      )}
                    </Field>
                    <p className="-mt-2 mb-4 text-sm text-gray-500">
                      {t(`widgets.${c.widget}.description`)}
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
                  label={t('slideEditor.defaultDurationSeconds')}
                  error={errors.defaultDurationMs}
                  hint={t('slideBulk.durationHint')}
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
                <Field label={t('fields.tag')} className="mb-0">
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
              title={t('common.preview')}
              actions={
                <div
                  className="flex rounded-default border border-border bg-white"
                  role="group"
                  aria-label={t('slideEditor.orientation')}
                >
                  {[
                    { v: false, icon: Monitor, label: t('slideEditor.landscape169') },
                    { v: true, icon: Smartphone, label: t('slideEditor.portrait916') },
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
                    {form.type === 'frame'
                      ? t('slideEditor.enterAddress')
                      : t('slideEditor.chooseFile')}
                  </div>
                )}
              </ScaledStage>
            </CardBody>
          </Card>
          {slideId && (
            <Card>
              <CardHeader title={t('slideEditor.usedIn')} />
              <CardBody>
                {usedBy.length === 0 ? (
                  <p className="text-sm text-gray-500">{t('slideEditor.inNoChannel')}</p>
                ) : (
                  <ul className="space-y-1 text-sm">
                    {usedBy.map((u) => (
                      <li key={`${u.kind}-${u.id}`}>
                        <Link
                          to={
                            u.kind === 'channel'
                              ? `/admin/channels/${u.id}`
                              : `/admin/slides/${u.id}`
                          }
                          className="text-primary hover:underline"
                        >
                          {u.name}
                        </Link>
                        <span className="text-gray-500">
                          {' '}
                          ·{' '}
                          {u.kind === 'channel'
                            ? t('slideEditor.kindChannel')
                            : t('slideEditor.kindComposition')}
                        </span>
                        {u.count > 1 && (
                          <span className="text-gray-500">
                            {' '}
                            {t('slideEditor.times', { count: u.count })}
                          </span>
                        )}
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
        title={t('channelEditor.unsavedTitle')}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => blocker.reset?.()}>
              {t('channelEditor.stay')}
            </Button>
            <Button variant="danger" onClick={() => blocker.proceed?.()}>
              {t('channelEditor.leaveWithoutSaving')}
            </Button>
          </>
        }
      >
        {t('slideEditor.unsavedMessage')}
      </Modal>
    </>
  );
}
