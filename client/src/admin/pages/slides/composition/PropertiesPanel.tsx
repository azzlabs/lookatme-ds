import {
  FITS,
  SHAPES,
  TEXT_FONTS,
  WIDGET_IDS,
  defaultWidgetConfig,
  type LayerContent,
  type RenderMediaDto,
  type SlideDetailDto,
  type WidgetId,
} from '@lookatme/shared';
import { useQuery } from '@tanstack/react-query';
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalDistributeCenter,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalDistributeCenter,
  Bold,
  ExternalLink,
  Italic,
  Link2,
  List,
  ListOrdered,
  RemoveFormatting,
  Strikethrough,
  Trash2,
  Underline,
  type LucideIcon,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { apiFetch } from '../../../../lib/api.js';
import { cn } from '../../../../lib/cn.js';
import { Button } from '../../../../ui/Button.js';
import { Alert } from '../../../../ui/Feedback.js';
import { Checkbox, Field, Input, Select, Switch } from '../../../../ui/Form.js';
import { TagInput, type TagChoice } from '../../../../ui/Tags.js';
import { FrameCheckButton } from '../FrameCheckButton.js';
import { POSITIONS } from '../slideMeta.js';
import { WidgetPropsForm } from '../WidgetPropsForm.js';
import type { AlignMode, EditorDoc, EditorLayer } from './model.js';
import { layerName } from './model.js';
import { NumField, PanelTitle } from './panels.js';
import { t } from '../../../../lib/i18n.js';

type Content<T extends LayerContent['type']> = Extract<LayerContent, { type: T }>;

export interface PropertiesActions {
  patchLayer: (id: string, fn: (l: EditorLayer) => EditorLayer, mergeKey?: string) => void;
  patchCanvas: (fn: (c: EditorDoc['canvas']) => EditorDoc['canvas'], mergeKey?: string) => void;
  pickMedia: (kind: 'image' | 'video', apply: (m: RenderMediaDto) => void) => void;
  pickSlide: (apply: (slideId: number) => void) => void;
  align: (mode: AlignMode) => void;
  distribute: (axis: 'x' | 'y') => void;
  remove: () => void;
}

export interface SlideMeta {
  durationSec: number;
  setDurationSec: (v: number) => void;
  tags: TagChoice[];
  setTags: (t: TagChoice[]) => void;
}

const RESOLUTIONS = [
  { w: 1920, h: 1080, label: t('importsPage.resFullHdLandscape') },
  { w: 1080, h: 1920, label: t('importsPage.resFullHdPortrait') },
  { w: 3840, h: 2160, label: t('importsPage.resUhdLandscape') },
  { w: 2160, h: 3840, label: t('importsPage.resUhdPortrait') },
  { w: 1280, h: 720, label: 'HD (1280 × 720)' },
  { w: 1080, h: 1080, label: t('composition.resSquare') },
];

export function PropertiesPanel({
  doc,
  selected,
  media,
  editingText,
  layerErrors,
  canvasErrors,
  actions,
  meta,
  disabled,
}: {
  doc: EditorDoc;
  selected: EditorLayer[];
  media: Record<number, RenderMediaDto>;
  editingText: boolean;
  layerErrors: Map<string, Record<string, string>>;
  canvasErrors: Record<string, string>;
  actions: PropertiesActions;
  meta: SlideMeta;
  disabled?: boolean;
}) {
  if (selected.length > 1)
    return <MultiSelection count={selected.length} actions={actions} disabled={disabled} />;
  if (selected.length === 1) {
    const l = selected[0]!;
    return (
      <LayerProperties
        layer={l}
        media={media}
        editingText={editingText}
        errors={layerErrors.get(l.id) ?? {}}
        actions={actions}
        disabled={disabled}
      />
    );
  }
  return (
    <CanvasProperties
      doc={doc}
      media={media}
      errors={canvasErrors}
      actions={actions}
      meta={meta}
      disabled={disabled}
    />
  );
}

function Section({
  title,
  children,
  content,
}: {
  title: string;
  children: ReactNode;
  /** Section of the layer's content (target of the double click on the canvas). */
  content?: boolean;
}) {
  return (
    <section className="border-b border-border px-3 py-3" data-content={content || undefined}>
      <h3 className="mb-2 text-xs font-bold tracking-wide text-gray-500 uppercase">{title}</h3>
      {children}
    </section>
  );
}

function ColorField({
  label,
  value,
  onChange,
  allowTransparent,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  allowTransparent?: boolean;
}) {
  const transparent = value === 'transparent';
  return (
    <div className="mb-3 flex items-center justify-between gap-2">
      <span className="text-sm text-gray-700">{label}</span>
      <div className="flex items-center gap-2">
        {allowTransparent && (
          <Checkbox
            label={<span className="text-xs">{t('common.transparent')}</span>}
            checked={transparent}
            onChange={(e) => onChange(e.target.checked ? 'transparent' : '#ffffff')}
          />
        )}
        {!transparent && (
          <input
            type="color"
            aria-label={label}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            className="h-7 w-10 cursor-pointer rounded border border-gray-300 bg-white p-0.5"
          />
        )}
      </div>
    </div>
  );
}

function IconButtons<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; icon?: LucideIcon; text?: string; title: string }[];
  value?: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div
      className="flex rounded-default border border-gray-300 bg-white"
      role="group"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          title={o.title}
          aria-label={o.title}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={cn(
            'flex flex-1 items-center justify-center px-1.5 py-1 text-xs',
            value === o.value ? 'bg-primary text-white' : 'text-gray-600 hover:bg-gray-100',
          )}
        >
          {o.icon ? <o.icon className="size-4" /> : o.text}
        </button>
      ))}
    </div>
  );
}

function MultiSelection({
  count,
  actions,
  disabled,
}: {
  count: number;
  actions: PropertiesActions;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled}>
      <PanelTitle>{count} livelli selezionati</PanelTitle>
      <AlignTools actions={actions} distribute={count >= 3} />
      <div className="p-3">
        <Button variant="danger" size="sm" icon={Trash2} onClick={actions.remove}>
          {t('composition.deleteLayers')}
        </Button>
      </div>
    </fieldset>
  );
}

function AlignTools({ actions, distribute }: { actions: PropertiesActions; distribute: boolean }) {
  const items: { mode: AlignMode; icon: LucideIcon; title: string }[] = [
    { mode: 'left', icon: AlignStartVertical, title: t('composition.alignLeft') },
    { mode: 'hcenter', icon: AlignCenterVertical, title: t('composition.centerH') },
    { mode: 'right', icon: AlignEndVertical, title: t('composition.alignRight') },
    { mode: 'top', icon: AlignStartHorizontal, title: t('composition.alignTop') },
    { mode: 'vcenter', icon: AlignCenterHorizontal, title: t('composition.centerV') },
    { mode: 'bottom', icon: AlignEndHorizontal, title: t('composition.alignBottom') },
  ];
  return (
    <Section title={t('composition.alignSection')}>
      <div className="flex flex-wrap gap-1">
        {items.map((i) => (
          <button
            key={i.mode}
            type="button"
            title={i.title}
            aria-label={i.title}
            onClick={() => actions.align(i.mode)}
            className="rounded p-1.5 text-gray-600 hover:bg-gray-100"
          >
            <i.icon className="size-4" />
          </button>
        ))}
        {distribute && (
          <>
            <button
              type="button"
              title={t('composition.distributeH')}
              aria-label={t('composition.distributeH')}
              onClick={() => actions.distribute('x')}
              className="rounded p-1.5 text-gray-600 hover:bg-gray-100"
            >
              <AlignHorizontalDistributeCenter className="size-4" />
            </button>
            <button
              type="button"
              title={t('composition.distributeV')}
              aria-label={t('composition.distributeV')}
              onClick={() => actions.distribute('y')}
              className="rounded p-1.5 text-gray-600 hover:bg-gray-100"
            >
              <AlignVerticalDistributeCenter className="size-4" />
            </button>
          </>
        )}
      </div>
      <p className="mt-1 text-xs text-gray-500">{t('composition.alignHint')}</p>
    </Section>
  );
}

// ── Canvas ───────────────────────────────────────────────────────────────────

function CanvasProperties({
  doc,
  media,
  errors,
  actions,
  meta,
  disabled,
}: {
  doc: EditorDoc;
  media: Record<number, RenderMediaDto>;
  errors: Record<string, string>;
  actions: PropertiesActions;
  meta: SlideMeta;
  disabled?: boolean;
}) {
  const c = doc.canvas;
  const preset = RESOLUTIONS.find((r) => r.w === c.width && r.h === c.height);
  const bgMedia = c.background.mediaId ? media[c.background.mediaId] : undefined;
  return (
    <fieldset disabled={disabled}>
      <PanelTitle>{t('composition.canvas')}</PanelTitle>
      <Section title={t('importsPage.resolution')}>
        <Select
          aria-label={t('importsPage.resolution')}
          value={preset ? `${preset.w}x${preset.h}` : 'custom'}
          onChange={(e) => {
            const r = RESOLUTIONS.find((x) => `${x.w}x${x.h}` === e.target.value);
            if (r) actions.patchCanvas((cv) => ({ ...cv, width: r.w, height: r.h }));
          }}
          className="mb-2 text-sm"
        >
          {RESOLUTIONS.map((r) => (
            <option key={r.label} value={`${r.w}x${r.h}`}>
              {r.label}
            </option>
          ))}
          <option value="custom">{t('screens.custom')}</option>
        </Select>
        <div className="grid grid-cols-2 gap-2">
          <NumField
            label={t('composition.widthShort')}
            value={c.width}
            min={100}
            max={7680}
            onChange={(v) =>
              actions.patchCanvas((cv) => ({ ...cv, width: Math.round(v) }), 'canvas-w')
            }
          />
          <NumField
            label={t('composition.heightShort')}
            value={c.height}
            min={100}
            max={7680}
            onChange={(v) =>
              actions.patchCanvas((cv) => ({ ...cv, height: Math.round(v) }), 'canvas-h')
            }
          />
        </div>
        <p className="mt-1 text-xs text-gray-500">{t('composition.resolutionHint')}</p>
      </Section>
      <Section title={t('widgetFields.background')}>
        <ColorField
          label={t('fields.color')}
          value={c.background.color}
          allowTransparent
          onChange={(color) =>
            actions.patchCanvas(
              (cv) => ({ ...cv, background: { ...cv.background, color } }),
              'canvas-bg',
            )
          }
        />
        <div className="mb-2 flex items-center gap-2">
          <div className="h-12 w-20 shrink-0 overflow-hidden rounded border border-border bg-gray-100">
            {bgMedia && <img src={bgMedia.url} alt="" className="h-full w-full object-cover" />}
          </div>
          <div className="flex flex-col items-start gap-1">
            <Button
              size="sm"
              variant="light"
              onClick={() =>
                actions.pickMedia('image', (m) =>
                  actions.patchCanvas((cv) => ({
                    ...cv,
                    background: { ...cv.background, mediaId: m.id },
                  })),
                )
              }
            >
              {bgMedia ? t('composition.changeImage') : t('composition.backgroundImage')}
            </Button>
            {c.background.mediaId && (
              <button
                type="button"
                className="text-xs text-danger hover:underline"
                onClick={() =>
                  actions.patchCanvas((cv) => ({
                    ...cv,
                    background: { ...cv.background, mediaId: null },
                  }))
                }
              >
                {t('composition.removeImage')}
              </button>
            )}
          </div>
        </div>
        {errors['config.canvas.background.mediaId'] && (
          <p className="mb-2 text-sm text-danger">{errors['config.canvas.background.mediaId']}</p>
        )}
        {c.background.mediaId && (
          <Select
            aria-label={t('composition.bgFit')}
            value={c.background.fit}
            onChange={(e) =>
              actions.patchCanvas((cv) => ({
                ...cv,
                background: { ...cv.background, fit: e.target.value as (typeof FITS)[number] },
              }))
            }
            className="text-sm"
          >
            {FITS.map((f) => (
              <option key={f} value={f}>
                {t(`fits.${f}`)}
              </option>
            ))}
          </Select>
        )}
      </Section>
      <Section title={t('slideEditor.slide')}>
        <Field
          label={t('slideEditor.defaultDurationSeconds')}
          error={errors.defaultDurationMs}
          className="mb-3"
        >
          {(a) => (
            <Input
              {...a}
              type="number"
              min={1}
              step={0.5}
              value={meta.durationSec}
              onChange={(e) => meta.setDurationSec(Number(e.target.value))}
              onKeyDown={(e) => e.stopPropagation()}
              className="max-w-32 text-sm"
            />
          )}
        </Field>
        <Field label={t('fields.tag')} className="mb-0">
          {(a) => <TagInput id={a.id} value={meta.tags} onChange={meta.setTags} />}
        </Field>
      </Section>
      <p className="px-3 py-3 text-xs text-gray-500">{t('composition.selectLayerHint')}</p>
    </fieldset>
  );
}

// ── Layer ────────────────────────────────────────────────────────────────────

function LayerProperties({
  layer: l,
  media,
  editingText,
  errors,
  actions,
  disabled,
}: {
  layer: EditorLayer;
  media: Record<number, RenderMediaDto>;
  editingText: boolean;
  errors: Record<string, string>;
  actions: PropertiesActions;
  disabled?: boolean;
}) {
  const patch = (p: Partial<EditorLayer>, key?: string) =>
    actions.patchLayer(l.id, (x) => ({ ...x, ...p }), key ? `${l.id}:${key}` : undefined);
  const setContent = (p: Partial<LayerContent>, key?: string) =>
    actions.patchLayer(
      l.id,
      (x) => ({ ...x, content: { ...x.content, ...p } as LayerContent }),
      key ? `${l.id}:c:${key}` : undefined,
    );
  const errorList = Object.values(errors);

  return (
    <fieldset disabled={disabled}>
      <PanelTitle
        actions={
          <button
            type="button"
            onClick={actions.remove}
            className="rounded p-1 text-gray-500 hover:bg-gray-100 hover:text-danger"
            title={t('composition.deleteLayerTitle')}
            aria-label={t('composition.deleteLayer')}
          >
            <Trash2 className="size-4" />
          </button>
        }
      >
        {t(`layerTypes.${l.content.type}`)}
      </PanelTitle>
      {errorList.length > 0 && (
        <Alert tone="danger" className="m-3 mb-0 text-sm">
          {errorList[0]}
        </Alert>
      )}
      <Section title={t('composition.layer')}>
        <Input
          aria-label={t('composition.layerName')}
          value={l.name}
          placeholder={layerName(l)}
          onChange={(e) => patch({ name: e.target.value }, 'name')}
          onKeyDown={(e) => e.stopPropagation()}
          className="mb-2 text-sm"
        />
        <div className="mb-2 grid grid-cols-2 gap-2">
          <NumField label="X" value={l.x} onChange={(x) => patch({ x }, 'x')} />
          <NumField label="Y" value={l.y} onChange={(y) => patch({ y }, 'y')} />
          <NumField
            label={t('composition.widthShort')}
            value={l.w}
            min={4}
            onChange={(w) => patch({ w }, 'w')}
          />
          <NumField
            label={t('composition.heightShort')}
            value={l.h}
            min={4}
            onChange={(h) => patch({ h }, 'h')}
          />
          <NumField
            label="↻"
            value={l.rotation}
            min={-360}
            max={360}
            suffix="°"
            onChange={(rotation) => patch({ rotation }, 'rot')}
          />
          <NumField
            label="◜"
            value={l.radius}
            min={0}
            suffix="px"
            onChange={(radius) => patch({ radius }, 'radius')}
          />
        </div>
        <label className="mb-2 flex items-center gap-2 text-sm text-gray-700">
          <span className="w-16 shrink-0">{t('composition.opacity')}</span>
          <input
            type="range"
            min={0}
            max={100}
            value={Math.round(l.opacity * 100)}
            onChange={(e) => patch({ opacity: Number(e.target.value) / 100 }, 'opacity')}
            className="flex-1 accent-primary"
          />
          <span className="w-9 text-right text-xs">{Math.round(l.opacity * 100)}%</span>
        </label>
        <div className="flex flex-wrap gap-x-4 gap-y-1">
          <Switch
            label={t('composition.shadow')}
            checked={l.shadow}
            onChange={(shadow) => patch({ shadow })}
          />
          <Switch
            label={t('composition.locked')}
            checked={l.locked}
            onChange={(locked) => patch({ locked })}
          />
          <Switch
            label={t('composition.hidden')}
            checked={l.hidden}
            onChange={(hidden) => patch({ hidden })}
          />
        </div>
      </Section>
      <Section title={t('slideEditor.content')} content>
        <ContentForm
          layer={l}
          media={media}
          editingText={editingText}
          errors={errors}
          actions={actions}
          setContent={setContent}
        />
      </Section>
      <AlignTools actions={actions} distribute={false} />
    </fieldset>
  );
}

function ContentForm({
  layer,
  media,
  editingText,
  errors,
  actions,
  setContent,
}: {
  layer: EditorLayer;
  media: Record<number, RenderMediaDto>;
  editingText: boolean;
  errors: Record<string, string>;
  actions: PropertiesActions;
  setContent: (p: Partial<LayerContent>, key?: string) => void;
}) {
  const c = layer.content;
  switch (c.type) {
    case 'image':
    case 'video':
      return (
        <MediaForm c={c} media={media} errors={errors} actions={actions} setContent={setContent} />
      );
    case 'widget':
      return (
        <>
          <Select
            aria-label={t('slideEditor.widget')}
            value={c.widget}
            onChange={(e) => {
              const def = defaultWidgetConfig(e.target.value as WidgetId);
              setContent({ widget: def.widget, props: def.props } as Partial<LayerContent>);
            }}
            className="mb-3 text-sm"
          >
            {WIDGET_IDS.map((w) => (
              <option key={w} value={w}>
                {t(`widgets.${w}.name`)}
              </option>
            ))}
          </Select>
          <div className="text-sm">
            <WidgetPropsForm
              key={c.widget}
              widget={c.widget}
              value={c.props as Record<string, unknown>}
              onChange={(props) => setContent({ props } as Partial<LayerContent>, 'props')}
              errors={Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v]))}
              errorPrefix="content.props."
            />
          </div>
        </>
      );
    case 'frame':
      return (
        <>
          <Field label={t('slideEditor.pageUrl')} error={errors['content.url']} className="mb-3">
            {(a) => (
              <div className="flex gap-1">
                <Input
                  {...a}
                  type="url"
                  placeholder="https://…"
                  value={c.url}
                  onChange={(e) => setContent({ url: e.target.value.trim() }, 'url')}
                  onKeyDown={(e) => e.stopPropagation()}
                  className="text-sm"
                />
                <FrameCheckButton url={c.url} />
              </div>
            )}
          </Field>
          <label className="mb-2 flex items-center gap-2 text-sm text-gray-700">
            <span className="w-16 shrink-0">Zoom</span>
            <input
              type="range"
              min={25}
              max={200}
              step={5}
              value={Math.round(c.zoom * 100)}
              onChange={(e) => setContent({ zoom: Number(e.target.value) / 100 }, 'zoom')}
              className="flex-1 accent-primary"
            />
            <span className="w-9 text-right text-xs">{Math.round(c.zoom * 100)}%</span>
          </label>
          <div className="mb-2 grid grid-cols-1">
            <NumField
              label="⟳"
              value={c.refreshIntervalSec}
              min={0}
              max={86_400}
              suffix={t('composition.refreshSuffix')}
              onChange={(v) => setContent({ refreshIntervalSec: Math.round(v) }, 'refresh')}
            />
          </div>
          <div className="flex flex-col gap-1">
            <Switch
              label={t('slideEditor.transparent')}
              checked={c.transparent}
              onChange={(transparent) => setContent({ transparent })}
            />
            <Switch
              label={t('composition.allowScripts')}
              checked={c.allowScripts}
              onChange={(allowScripts) => setContent({ allowScripts })}
            />
          </div>
        </>
      );
    case 'text':
      return <TextForm c={c} editing={editingText} setContent={setContent} />;
    case 'shape':
      return (
        <>
          <div className="mb-3">
            <IconButtons
              label={t('composition.shape')}
              value={c.shape}
              onChange={(shape) => setContent({ shape })}
              options={SHAPES.map((s) => ({
                value: s,
                text: s === 'rect' ? t('composition.rect') : t('composition.ellipse'),
                title: s === 'rect' ? t('composition.rect') : t('composition.ellipse'),
              }))}
            />
          </div>
          <ColorField
            label={t('composition.fill')}
            value={c.fill}
            allowTransparent
            onChange={(fill) => setContent({ fill }, 'fill')}
          />
          <ColorField
            label={t('composition.stroke')}
            value={c.stroke}
            allowTransparent
            onChange={(stroke) => setContent({ stroke }, 'stroke')}
          />
          <div className="mb-2 grid grid-cols-1">
            <NumField
              label="▭"
              value={c.strokeWidth}
              min={0}
              max={500}
              suffix={t('composition.strokeSuffix')}
              onChange={(strokeWidth) => setContent({ strokeWidth }, 'sw')}
            />
          </div>
          <Switch
            label={t('composition.dashed')}
            checked={c.dashed}
            onChange={(dashed) => setContent({ dashed })}
          />
        </>
      );
    case 'slide':
      return <SlideForm c={c} errors={errors} actions={actions} setContent={setContent} />;
  }
}

function MediaForm({
  c,
  media,
  errors,
  actions,
  setContent,
}: {
  c: Content<'image'> | Content<'video'>;
  media: Record<number, RenderMediaDto>;
  errors: Record<string, string>;
  actions: PropertiesActions;
  setContent: (p: Partial<LayerContent>, key?: string) => void;
}) {
  const m = media[c.mediaId];
  return (
    <>
      <div className="mb-3 flex items-center gap-2">
        <div className="h-12 w-20 shrink-0 overflow-hidden rounded border border-border bg-gray-100">
          {m &&
            (m.kind === 'image' ? (
              <img src={m.url} alt="" className="h-full w-full object-cover" />
            ) : (
              <video src={m.url} muted className="h-full w-full object-cover" />
            ))}
        </div>
        <Button
          size="sm"
          variant="light"
          onClick={() => actions.pickMedia(c.type, (x) => setContent({ mediaId: x.id }))}
        >
          {c.type === 'image' ? t('composition.changeImage') : t('composition.changeVideo')}
        </Button>
      </div>
      {errors['content.mediaId'] && (
        <p className="mb-2 text-sm text-danger">{errors['content.mediaId']}</p>
      )}
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Select
          aria-label={t('widgetFields.fit')}
          value={c.fit}
          onChange={(e) => setContent({ fit: e.target.value as (typeof FITS)[number] })}
          className="text-sm"
        >
          {FITS.map((f) => (
            <option key={f} value={f}>
              {t(`fits.${f}`)}
            </option>
          ))}
        </Select>
        <Select
          aria-label={t('positions.label')}
          value={c.position}
          onChange={(e) => setContent({ position: e.target.value })}
          className="text-sm"
        >
          {POSITIONS.map(([v, label]) => (
            <option key={v} value={v}>
              {label}
            </option>
          ))}
        </Select>
      </div>
      <ColorField
        label={t('widgetFields.background')}
        value={c.background}
        onChange={(background) => setContent({ background }, 'bg')}
      />
      {c.type === 'video' && (
        <div className="flex flex-col gap-1">
          <Switch
            label={t('slideEditor.muted')}
            checked={c.muted}
            onChange={(muted) => setContent({ muted })}
          />
          <Switch
            label={t('composition.loop')}
            checked={c.loop}
            onChange={(loop) => setContent({ loop })}
          />
        </div>
      )}
    </>
  );
}

/** Formatting of the selected text during inline editing. */
function TextForm({
  c,
  editing,
  setContent,
}: {
  c: Content<'text'>;
  editing: boolean;
  setContent: (p: Partial<LayerContent>, key?: string) => void;
}) {
  const exec = (cmd: string, value?: string) => document.execCommand(cmd, false, value);
  const tools: { icon: LucideIcon; title: string; run: () => void }[] = [
    { icon: Bold, title: t('composition.bold'), run: () => exec('bold') },
    { icon: Italic, title: t('composition.italic'), run: () => exec('italic') },
    { icon: Underline, title: t('composition.underline'), run: () => exec('underline') },
    { icon: Strikethrough, title: t('composition.strike'), run: () => exec('strikeThrough') },
    {
      icon: Link2,
      title: t('composition.link'),
      run: () => {
        const url = window.prompt(t('composition.linkPrompt'));
        if (url && /^(https?:\/\/|mailto:)/i.test(url.trim())) exec('createLink', url.trim());
      },
    },
    { icon: List, title: t('composition.bulletList'), run: () => exec('insertUnorderedList') },
    {
      icon: ListOrdered,
      title: t('composition.numberedList'),
      run: () => exec('insertOrderedList'),
    },
    {
      icon: RemoveFormatting,
      title: t('composition.clearFormat'),
      run: () => exec('removeFormat'),
    },
  ];
  return (
    <>
      <div
        data-text-toolbar
        className={cn(
          'mb-1 flex flex-wrap gap-0.5 rounded-default border border-gray-300 p-0.5',
          !editing && 'opacity-50',
        )}
      >
        {tools.map((t) => (
          <button
            key={t.title}
            type="button"
            title={t.title}
            aria-label={t.title}
            disabled={!editing}
            // The click must not take focus (and the selection) away from the text.
            onMouseDown={(e) => e.preventDefault()}
            onClick={t.run}
            className="rounded p-1 text-gray-700 hover:bg-gray-100 disabled:cursor-not-allowed"
          >
            <t.icon className="size-4" />
          </button>
        ))}
      </div>
      <p className="mb-3 text-xs text-gray-500">
        {editing ? t('composition.textToolbarHint') : t('composition.textEditHint')}
      </p>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <Select
          aria-label={t('widgetFields.font')}
          value={c.fontFamily}
          onChange={(e) =>
            setContent({ fontFamily: e.target.value as (typeof TEXT_FONTS)[number] })
          }
          className="text-sm"
        >
          {TEXT_FONTS.map((f) => (
            <option key={f} value={f}>
              {f === 'system-ui'
                ? t('widgetFields.fontSystem')
                : f === 'monospace'
                  ? t('widgetFields.fontMonospace')
                  : f}
            </option>
          ))}
        </Select>
        <NumField
          label="Aa"
          value={c.fontSize}
          min={6}
          max={1000}
          suffix="px"
          onChange={(fontSize) => setContent({ fontSize }, 'fs')}
        />
        <NumField
          label="↕"
          value={c.lineHeight}
          min={0.6}
          max={4}
          step={0.05}
          digits={2}
          onChange={(lineHeight) => setContent({ lineHeight }, 'lh')}
        />
        <NumField
          label="▣"
          value={c.padding}
          min={0}
          max={1000}
          suffix="px"
          onChange={(padding) => setContent({ padding }, 'pad')}
        />
      </div>
      <div className="mb-2 grid grid-cols-2 gap-2">
        <IconButtons
          label={t('composition.hAlign')}
          value={c.align}
          onChange={(align) => setContent({ align })}
          options={[
            { value: 'left', text: '⇤', title: t('widgetFields.positionLeft') },
            { value: 'center', text: '↔', title: t('composition.alignCenterOpt') },
            { value: 'right', text: '⇥', title: t('widgetFields.positionRight') },
            { value: 'justify', text: '☰', title: t('composition.justify') },
          ]}
        />
        <IconButtons
          label={t('composition.vAlign')}
          value={c.verticalAlign}
          onChange={(verticalAlign) => setContent({ verticalAlign })}
          options={[
            { value: 'top', text: '⤒', title: t('widgetFields.alignTop') },
            { value: 'middle', text: '↕', title: t('composition.alignCenterOpt') },
            { value: 'bottom', text: '⤓', title: t('widgetFields.alignBottom') },
          ]}
        />
      </div>
      <ColorField
        label={t('widgetFields.textColor')}
        value={c.color}
        onChange={(color) => setContent({ color }, 'color')}
      />
      <ColorField
        label={t('widgetFields.background')}
        value={c.background}
        allowTransparent
        onChange={(background) => setContent({ background }, 'bg')}
      />
    </>
  );
}

function SlideForm({
  c,
  errors,
  actions,
  setContent,
}: {
  c: Content<'slide'>;
  errors: Record<string, string>;
  actions: PropertiesActions;
  setContent: (p: Partial<LayerContent>, key?: string) => void;
}) {
  const q = useQuery({
    queryKey: ['slide', c.slideId],
    queryFn: () => apiFetch<SlideDetailDto>(`/api/slides/${c.slideId}`),
    retry: false,
  });
  return (
    <>
      <p className="mb-2 text-sm">
        {q.data ? (
          <strong>{q.data.name}</strong>
        ) : q.isError ? (
          <span className="text-danger">{t('errors.slides.notFound')}</span>
        ) : (
          <span className="text-gray-500">{t('common.loading')}</span>
        )}
      </p>
      {errors['content.slideId'] && (
        <p className="mb-2 text-sm text-danger">{errors['content.slideId']}</p>
      )}
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="light"
          onClick={() => actions.pickSlide((slideId) => setContent({ slideId }))}
        >
          {t('composition.changeSlide')}
        </Button>
        <a
          href={`/admin/slides/${c.slideId}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-sm text-primary hover:underline"
        >
          {t('composition.openSlide')} <ExternalLink className="size-3.5" aria-hidden />
        </a>
      </div>
      <p className="mt-2 text-xs text-gray-500">{t('composition.includedSlideHint')}</p>
    </>
  );
}
