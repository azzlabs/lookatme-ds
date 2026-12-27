import {
  CHANNEL_LAYOUTS,
  channelInputSchema,
  defaultLayoutOptions,
  type ChannelDetailDto,
  type GridOptions,
  type LayoutOptions,
  type RenderDataDto,
} from '@lookatme/shared';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  Copy,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipBack,
  SkipForward,
  Smartphone,
  ToggleLeft,
  ToggleRight,
  Trash2,
} from 'lucide-react';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { Link, useBlocker, useNavigate, useParams } from 'react-router';
import { apiFetch } from '../../../lib/api.js';
import { useCan, useTimezone } from '../../../lib/auth.js';
import { RenderEnvProvider } from '../../../render/widgets/context.js';
import { cn } from '../../../lib/cn.js';
import { errorMessage } from '../../../lib/forms.js';
import type { ChannelControls } from '../../../render/ChannelRenderer.js';
import { ChannelView } from '../../../render/ChannelView.js';
import { ScaledStage } from '../../../render/ScaledStage.js';
import { Button, ButtonLink, IconButton } from '../../../ui/Button.js';
import { Card, CardBody, CardHeader } from '../../../ui/Card.js';
import { useConfirm } from '../../../ui/Confirm.js';
import { Alert, EmptyState, PageHeading } from '../../../ui/Feedback.js';
import { Checkbox, Field, Input, Select, Textarea } from '../../../ui/Form.js';
import { Modal } from '../../../ui/Modal.js';
import { Spinner } from '../../../ui/Spinner.js';
import { useToast } from '../../../ui/Toast.js';
import { secToMs } from '../slides/slideMeta.js';
import {
  applyDuration,
  fromDetail,
  fromSlide,
  toInput,
  totalDuration,
  toPreviewChannel,
  type EditorItem,
} from './channelEditorState.js';
import { ChannelItemsList } from './ChannelItemsList.js';
import { LayoutOptionsForm } from './LayoutOptionsForm.js';
import { SlidePickerModal } from './SlidePickerModal.js';
import { formatDuration, t, tNode } from '../../../lib/i18n.js';

export function ChannelEditorPage() {
  const id = Number(useParams().id);
  const query = useQuery({
    queryKey: ['channels', 'detail', id],
    queryFn: () => apiFetch<ChannelDetailDto>(`/api/channels/${id}`),
  });
  if (query.isPending) {
    return (
      <div className="flex justify-center py-20">
        <Spinner />
      </div>
    );
  }
  if (query.error) return <Alert tone="danger">{errorMessage(query.error)}</Alert>;
  // Mounted by id: an update made by others doesn't wipe the local changes.
  return <ChannelEditor key={query.data.id} channel={query.data} />;
}

interface Meta {
  name: string;
  slug: string;
  description: string;
  background: string;
  layout: (typeof CHANNEL_LAYOUTS)[number];
  layoutOptions: LayoutOptions;
}

function ChannelEditor({ channel }: { channel: ChannelDetailDto }) {
  const qc = useQueryClient();
  const toast = useToast();
  const confirm = useConfirm();
  const navigate = useNavigate();
  const canEdit = useCan('editor');

  const [meta, setMeta] = useState<Meta>({
    name: channel.name,
    slug: channel.slug,
    description: channel.description,
    background: channel.background,
    layout: channel.layout,
    layoutOptions: channel.layoutOptions,
  });
  const [items, setItems] = useState<EditorItem[]>(() => fromDetail(channel));
  const [dirty, setDirty] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filter, setFilter] = useState('');
  const [bulkSec, setBulkSec] = useState(10);
  const [includeVideos, setIncludeVideos] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [playing, setPlaying] = useState(true);
  const [portrait, setPortrait] = useState(false);
  const controls = useRef<ChannelControls>(null);
  const timezone = useTimezone();
  const renderEnv = useMemo(() => ({ now: Date.now, timezone }), [timezone]);

  const blocker = useBlocker(dirty && !leaving);

  const changeItems = (next: EditorItem[]) => {
    setItems(next);
    setDirty(true);
  };
  const changeMeta = (p: Partial<Meta>) => {
    setMeta((m) => ({ ...m, ...p }));
    setDirty(true);
  };
  const changeOptions = (p: Partial<LayoutOptions>) =>
    changeMeta({ layoutOptions: { ...meta.layoutOptions, ...p } as LayoutOptions });

  const save = useMutation({
    mutationFn: async () => {
      const body = meta;
      const parsed = channelInputSchema.safeParse(body);
      if (!parsed.success) {
        setErrors(
          Object.fromEntries(parsed.error.issues.map((i) => [i.path.join('.'), i.message])),
        );
        throw new Error(t('channelEditor.checkFields'));
      }
      setErrors({});
      await apiFetch(`/api/channels/${channel.id}`, { method: 'PUT', body });
      return apiFetch<ChannelDetailDto>(`/api/channels/${channel.id}/items`, {
        method: 'PUT',
        body: { items: toInput(items) },
      });
    },
    onSuccess: (saved) => {
      setItems(fromDetail(saved));
      setSelected(new Set());
      setDirty(false);
      toast.success(t('channelEditor.saved'));
      qc.setQueryData(['channels', 'detail', channel.id], saved);
      void qc.invalidateQueries({ queryKey: ['channels'] });
    },
    onError: (err) => {
      const details = (err as { details?: Record<string, string[]> }).details;
      if (details && typeof details === 'object') {
        setErrors(
          Object.fromEntries(
            Object.entries(details).map(([k, v]) => [k, String(Array.isArray(v) ? v[0] : v)]),
          ),
        );
      }
      toast.error(
        errorMessage(err) === t('errors.unexpectedShort')
          ? (err as Error).message
          : errorMessage(err),
      );
    },
  });

  const remove = useMutation({
    mutationFn: () => apiFetch<void>(`/api/channels/${channel.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      setLeaving(true);
      toast.success(t('channelEditor.deleted'));
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate('/admin/channels', { replace: true });
    },
    onError: (err) => toast.error(errorMessage(err)),
  });
  const duplicate = useMutation({
    mutationFn: () =>
      apiFetch<ChannelDetailDto>(`/api/channels/${channel.id}/duplicate`, { method: 'POST' }),
    onSuccess: (copy) => {
      toast.success(t('channelEditor.duplicated'));
      void qc.invalidateQueries({ queryKey: ['channels'] });
      void navigate(`/admin/channels/${copy.id}`);
    },
    onError: (err) => toast.error(errorMessage(err)),
  });

  const basePreview = useMemo(
    () =>
      toPreviewChannel(
        channel.id,
        meta.name,
        meta.background,
        meta.layout,
        meta.layoutOptions,
        items,
      ),
    [channel.id, meta.name, meta.background, meta.layout, meta.layoutOptions, items],
  );
  // Compositions need the included slides and their media.
  const compositionIds = useMemo(
    () => [...new Set(items.filter((i) => i.slide.type === 'composition').map((i) => i.slide.id))],
    [items],
  );
  const included = useQueries({
    queries: compositionIds.map((id) => ({
      queryKey: ['slide-render', id],
      queryFn: () => apiFetch<RenderDataDto>(`/api/slides/${id}/render-data`),
      staleTime: 60_000,
    })),
    combine: (results) => results.map((r) => r.data),
  });
  const preview = useMemo(() => {
    let { slides, media } = basePreview;
    for (const rd of included) {
      if (!rd) continue;
      slides = { ...rd.slides, ...slides };
      media = { ...media, ...rd.media };
    }
    return { ...basePreview, slides, media };
  }, [basePreview, included]);
  const activeCount = items.filter((i) => i.isEnabled).length;
  const sel = selected.size ? selected : null;

  return (
    <>
      <PageHeading
        title={meta.name || t('channelEditor.channel')}
        actions={
          <>
            <ButtonLink to="/admin/channels" variant="light" icon={ArrowLeft}>
              {t('nav.channels')}
            </ButtonLink>
            {canEdit && (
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
                        title: t('channelEditor.deleteTitle'),
                        message:
                          t('channelEditor.deleteMessage', { name: channel.name }) +
                          (channel.screens.length > 0
                            ? ` ${t('channelEditor.deleteScreensNote', {
                                screens: channel.screens.map((s) => s.name).join(', '),
                              })}`
                            : ''),
                        confirmLabel: t('common.delete'),
                        variant: 'danger',
                      })
                    )
                      remove.mutate();
                  }}
                >
                  {t('common.delete')}
                </Button>
                <Button
                  variant="info"
                  icon={Save}
                  split
                  loading={save.isPending}
                  disabled={!dirty}
                  onClick={() => save.mutate()}
                >
                  {t('common.save')}
                </Button>
              </>
            )}
          </>
        }
      />

      <div className="grid gap-x-6 xl:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]">
        <div className="min-w-0">
          <Card>
            <CardHeader
              title={t('channelEditor.slidesCount', { count: items.length })}
              actions={
                canEdit && (
                  <Button size="sm" icon={Plus} onClick={() => setPickerOpen(true)}>
                    {t('channelEditor.addSlides')}
                  </Button>
                )
              }
            />
            {items.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-border px-4 py-3 text-sm">
                <Input
                  type="search"
                  aria-label={t('channelEditor.filterAria')}
                  placeholder={t('channelEditor.filterPlaceholder')}
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  className="w-48 py-1 text-sm"
                />
                {canEdit && (
                  <>
                    <span className="ml-auto flex items-center gap-1">
                      {t('fields.duration')}
                      <Input
                        type="number"
                        min={1}
                        step={0.5}
                        aria-label={t('channelEditor.durationAria')}
                        value={bulkSec}
                        onChange={(e) => setBulkSec(Number(e.target.value))}
                        className="w-20 py-1 text-sm"
                      />
                      s
                    </span>
                    <Button
                      size="sm"
                      variant="info"
                      disabled={!(bulkSec >= 1)}
                      onClick={() =>
                        changeItems(applyDuration(items, secToMs(bulkSec), sel, includeVideos))
                      }
                    >
                      {sel
                        ? t('channelEditor.applyToSelected', { count: sel.size })
                        : t('channelEditor.applyToAll')}
                    </Button>
                    <Checkbox
                      label={t('channelEditor.includeVideos')}
                      checked={includeVideos}
                      onChange={(e) => setIncludeVideos(e.target.checked)}
                    />
                  </>
                )}
              </div>
            )}
            {canEdit && selected.size > 0 && (
              <div className="flex flex-wrap items-center gap-2 border-b border-primary/20 bg-primary/10 px-4 py-2 text-sm">
                <span className="font-bold">{selected.size} selezionate</span>
                <Button
                  size="sm"
                  variant="light"
                  icon={ToggleRight}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, isEnabled: true } : i)),
                    )
                  }
                >
                  {t('channelEditor.enable')}
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={ToggleLeft}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, isEnabled: false } : i)),
                    )
                  }
                >
                  {t('users.deactivate')}
                </Button>
                <Button
                  size="sm"
                  variant="light"
                  icon={RotateCcw}
                  onClick={() =>
                    changeItems(
                      items.map((i) => (selected.has(i.key) ? { ...i, durationMs: null } : i)),
                    )
                  }
                >
                  {t('channelEditor.defaultDuration')}
                </Button>
                <Button
                  size="sm"
                  variant="danger"
                  icon={Trash2}
                  onClick={() => {
                    changeItems(items.filter((i) => !selected.has(i.key)));
                    setSelected(new Set());
                  }}
                >
                  {t('channelEditor.removeFromChannel')}
                </Button>
                <Button
                  size="sm"
                  variant="link"
                  className="ml-auto"
                  onClick={() => setSelected(new Set())}
                >
                  {t('list.clearSelection')}
                </Button>
                <Button
                  size="sm"
                  variant="link"
                  onClick={() => setSelected(new Set(items.map((i) => i.key)))}
                >
                  {t('channelEditor.selectAll')}
                </Button>
              </div>
            )}
            {items.length === 0 ? (
              <EmptyState
                icon={Plus}
                title={t('channelEditor.empty')}
                action={
                  canEdit && (
                    <Button icon={Plus} onClick={() => setPickerOpen(true)}>
                      {t('channelEditor.addSlides')}
                    </Button>
                  )
                }
              >
                {t('channelEditor.emptyHint')}
              </EmptyState>
            ) : (
              <ChannelItemsList
                items={items}
                onChange={changeItems}
                selected={selected}
                onSelect={setSelected}
                filter={filter}
                readOnly={!canEdit}
              />
            )}
            {items.length > 0 && (
              <div className="flex flex-wrap justify-between gap-2 border-t border-border bg-gray-100 px-4 py-2 text-sm">
                <span>
                  {t('channelEditor.activeCount', { count: activeCount, total: items.length })}
                </span>
                <span>{cycleLabel(meta.layout, meta.layoutOptions, items, activeCount)}</span>
                {canEdit && (
                  <Button
                    size="sm"
                    variant="link"
                    className="p-0"
                    onClick={() => changeItems(items.map((i) => ({ ...i, durationMs: null })))}
                  >
                    {t('channelEditor.restoreDefaults')}
                  </Button>
                )}
              </div>
            )}
          </Card>
        </div>

        <div className="min-w-0">
          <Card>
            <CardHeader
              title={t('common.preview')}
              actions={
                <div className="flex items-center gap-1">
                  <IconButton
                    icon={SkipBack}
                    label={t('channelEditor.previousSlide')}
                    onClick={() => controls.current?.prev()}
                  />
                  <IconButton
                    icon={playing ? Pause : Play}
                    label={playing ? t('channelEditor.pause') : t('channelEditor.play')}
                    onClick={() => setPlaying((p) => !p)}
                  />
                  <IconButton
                    icon={SkipForward}
                    label={t('channelEditor.nextSlide')}
                    onClick={() => controls.current?.next()}
                  />
                  <IconButton
                    icon={portrait ? Monitor : Smartphone}
                    label={
                      portrait ? t('orientations.landscapeShort') : t('orientations.portraitShort')
                    }
                    onClick={() => setPortrait((p) => !p)}
                  />
                </div>
              }
            />
            <CardBody>
              <ScaledStage
                width={portrait ? 1080 : 1920}
                height={portrait ? 1920 : 1080}
                className={cn(
                  'mx-auto w-full rounded-default',
                  portrait ? 'aspect-[9/16] max-h-[60vh]' : 'aspect-video',
                )}
              >
                {preview.channel.items.length ? (
                  <RenderEnvProvider value={renderEnv}>
                    <ChannelView
                      key={`${meta.layout}-${JSON.stringify(meta.layoutOptions)}`}
                      channel={preview.channel}
                      slides={preview.slides}
                      media={preview.media}
                      playing={playing}
                      preview
                      controlRef={controls}
                    />
                  </RenderEnvProvider>
                ) : (
                  <div className="flex h-full items-center justify-center text-5xl text-gray-500">
                    {t('channelEditor.noActiveSlides')}
                  </div>
                )}
              </ScaledStage>
              <p className="mt-2 text-xs text-gray-500">{t('channelEditor.previewNote')}</p>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t('nav.settings')} />
            <CardBody>
              <fieldset disabled={!canEdit}>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  <Field label={t('fields.name')} required error={errors.name}>
                    {(a) => (
                      <Input
                        {...a}
                        value={meta.name}
                        onChange={(e) => changeMeta({ name: e.target.value })}
                      />
                    )}
                  </Field>
                  <Field label={t('fields.slug')} required error={errors.slug}>
                    {(a) => (
                      <Input
                        {...a}
                        value={meta.slug}
                        onChange={(e) => changeMeta({ slug: e.target.value })}
                        className="font-mono text-sm"
                      />
                    )}
                  </Field>
                </div>
                <Field label={t('fields.description')}>
                  {(a) => (
                    <Textarea
                      {...a}
                      rows={2}
                      value={meta.description}
                      onChange={(e) => changeMeta({ description: e.target.value })}
                    />
                  )}
                </Field>
                <div className="grid gap-x-4 sm:grid-cols-2">
                  <Field label={t('channelEditor.display')}>
                    {(a) => (
                      <Select
                        {...a}
                        value={meta.layout}
                        onChange={(e) => {
                          const layout = e.target.value as Meta['layout'];
                          changeMeta({ layout, layoutOptions: defaultLayoutOptions(layout) });
                        }}
                      >
                        {CHANNEL_LAYOUTS.map((l) => (
                          <option key={l} value={l}>
                            {t(`layouts.${l}`)}
                          </option>
                        ))}
                      </Select>
                    )}
                  </Field>
                  <Field label={t('widgetFields.background')}>
                    {(a) => (
                      <div>
                        <input
                          {...a}
                          type="color"
                          value={meta.background}
                          onChange={(e) => changeMeta({ background: e.target.value })}
                          className="h-9 w-14 cursor-pointer rounded-default border border-gray-400 bg-white p-1"
                        />
                      </div>
                    )}
                  </Field>
                </div>
                <LayoutOptionsForm
                  layout={meta.layout}
                  options={meta.layoutOptions}
                  onChange={changeOptions}
                  errors={errors}
                />
              </fieldset>
            </CardBody>
          </Card>

          <Card>
            <CardHeader title={t('channelEditor.screensUsing')} />
            <CardBody>
              {channel.screens.length === 0 ? (
                <p className="text-sm text-gray-500">{t('channelEditor.noScreens')}</p>
              ) : (
                <ul className="space-y-1 text-sm">
                  {channel.screens.map((s) => (
                    <li key={s.id}>
                      <Link to={`/admin/screens/${s.id}`} className="text-primary hover:underline">
                        {s.name}
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        </div>
      </div>

      <SlidePickerModal
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onAdd={(slides) => changeItems([...items, ...slides.map(fromSlide)])}
      />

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
        {t('channelEditor.unsavedMessage')}
      </Modal>
    </>
  );
}

/** Duration of one loop depending on the layout (scroll depends on the speed). */
function cycleLabel(
  layout: Meta['layout'],
  options: LayoutOptions,
  items: EditorItem[],
  activeCount: number,
): ReactNode {
  if (layout === 'scroll') return t('channelEditor.cycleScroll');
  if (layout === 'grid') {
    const o = options as GridOptions;
    const cells = o.columns * o.rows;
    if (activeCount <= cells) return t('channelEditor.cycleAllVisible', { cells });
    if (o.overflow === 'rotate-cells') return t('channelEditor.cycleRotateCells', { cells });
    const pages = Math.ceil(activeCount / cells);
    return tNode('channelEditor.cyclePages', {
      count: pages,
      duration: (
        <strong className="text-gray-800">{formatDuration(pages * o.pageDurationMs)}</strong>
      ),
    });
  }
  return tNode('channelEditor.cycleDuration', {
    duration: <strong className="text-gray-800">{formatDuration(totalDuration(items))}</strong>,
  });
}
