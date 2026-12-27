import {
  compositionConfigSchema,
  defaultWidgetConfig,
  frameConfigSchema,
  imageConfigSchema,
  shapeContentSchema,
  slideInputSchema,
  textContentSchema,
  videoConfigSchema,
  type CompositionConfig,
  type LayerContent,
  type LayerType,
  type MediaDto,
  type RenderDataDto,
  type RenderMediaDto,
  type RenderSlideDto,
  type SlideDetailDto,
  type SlideInput,
} from '@lookatme/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ArrowLeft, Eye, Grid3x3, Magnet, Minus, Plus, Redo2, Save, Undo2, X } from 'lucide-react';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from 'react';
import { Link, useBlocker, useNavigate } from 'react-router';
import { apiFetch } from '../../../../lib/api.js';
import { useCan, useTimezone } from '../../../../lib/auth.js';
import { cn } from '../../../../lib/cn.js';
import { errorMessage } from '../../../../lib/forms.js';
import { storage } from '../../../../lib/storage.js';
import { ScaledStage } from '../../../../render/ScaledStage.js';
import { SlideRenderer } from '../../../../render/SlideRenderer.js';
import { RenderEnvProvider } from '../../../../render/widgets/context.js';
import { Button } from '../../../../ui/Button.js';
import { Select } from '../../../../ui/Form.js';
import { Modal } from '../../../../ui/Modal.js';
import { toTagRefs, type TagChoice } from '../../../../ui/Tags.js';
import { useToast } from '../../../../ui/Toast.js';
import { MediaPicker } from '../../media/MediaPicker.js';
import { msToSec, secToMs } from '../slideMeta.js';
import {
  ContextMenu,
  GridToolModal,
  SlidePickModal,
  type MenuEntry,
  type MenuItem,
} from './dialogs.js';
import { EditorCanvas, type CanvasGestures } from './EditorCanvas.js';
import { historyReducer, initHistory } from './history.js';
import {
  align,
  boundsOf,
  distribute,
  fromConfig,
  layerName,
  makeLayer,
  toConfig,
  unionRect,
  type AlignMode,
  type EditorDoc,
  type EditorLayer,
  type Point,
  type Rect,
} from './model.js';
import {
  addLayers,
  arrange,
  cloneLayers,
  moveLayers,
  patchLayers,
  removeLayers,
  reorder,
  type Arrange,
} from './ops.js';
import { LayersPanel, Palette } from './panels.js';
import { PropertiesPanel, type PropertiesActions } from './PropertiesPanel.js';
import { locale, t } from '../../../../lib/i18n.js';

export interface CompositionEditorProps {
  slideId: number | null;
  name: string;
  config: CompositionConfig;
  durationMs: number;
  tags: TagChoice[];
  updatedAt: number | null;
  media: Record<number, RenderMediaDto>;
  slides: Record<number, RenderSlideDto>;
  /** Compositions that include this one (cannot be included). */
  ancestors: number[];
}

const CLIPBOARD_KEY = 'lam:composition-clipboard';
const DRAFT_INTERVAL_MS = 10_000;
const ZOOMS = [0.25, 0.5, 0.75, 1, 1.5, 2];
const GRID_STEPS = [8, 16, 32, 64];

interface Clipboard {
  layers: EditorLayer[];
  media: Record<number, RenderMediaDto>;
  slides: Record<number, RenderSlideDto>;
}

interface Draft {
  at: number;
  baseUpdatedAt: number | null;
  name: string;
  durationSec: number;
  doc: EditorDoc;
}

const draftKey = (slideId: number | null) => `lam:draft:composition:${slideId ?? 'new'}`;

const toRenderMedia = (m: MediaDto): RenderMediaDto => ({
  id: m.id,
  kind: m.kind,
  url: m.url,
  width: m.width,
  height: m.height,
  durationMs: m.durationMs,
});

const isTyping = (t: EventTarget | null) =>
  t instanceof HTMLElement && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));

/** Visual editor for compositions (see specs/09-composition-editor.md). */
export function CompositionEditor(props: CompositionEditorProps) {
  const navigate = useNavigate();
  const qc = useQueryClient();
  const toast = useToast();
  const canEdit = useCan('editor');
  const timezone = useTimezone();

  const [history, dispatch] = useReducer(
    historyReducer<EditorDoc>,
    props.config,
    (c: CompositionConfig) => initHistory(fromConfig(c)),
  );
  const doc = history.present;
  const [name, setName] = useState(props.name);
  const [durationSec, setDurationSec] = useState(msToSec(props.durationMs));
  const [tags, setTags] = useState(props.tags);
  const [saved, setSaved] = useState(() => ({
    doc,
    name: props.name,
    durationSec: msToSec(props.durationMs),
    tags: JSON.stringify(props.tags),
  }));
  const dirty =
    doc !== saved.doc ||
    name !== saved.name ||
    durationSec !== saved.durationSec ||
    JSON.stringify(tags) !== saved.tags;

  const [selected, setSelected] = useState<string[]>([]);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [zoomMode, setZoomMode] = useState<'fit' | number>('fit');
  const [fitZoom, setFitZoom] = useState(0.5);
  const zoom = zoomMode === 'fit' ? fitZoom : zoomMode;
  const [gridStep, setGridStep] = useState<number | null>(null);
  const [showGuides, setShowGuides] = useState(true);
  const [media, setMedia] = useState(props.media);
  const [slides, setSlides] = useState(props.slides);
  const [mediaPick, setMediaPick] = useState<{
    kind: 'image' | 'video';
    apply: (m: RenderMediaDto) => void;
  } | null>(null);
  const [slidePick, setSlidePick] = useState<{ apply: (id: number) => void } | null>(null);
  const [gridOpen, setGridOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [menu, setMenu] = useState<{ at: Point } | null>(null);
  const [errors, setErrors] = useState<{
    byLayer: Map<string, Record<string, string>>;
    other: Record<string, string>;
  }>({ byLayer: new Map(), other: {} });
  // End of a text edit: clear the selection left on the canvas.
  useEffect(() => {
    if (!editingId) window.getSelection()?.removeAllRanges();
  }, [editingId]);
  const [createdId, setCreatedId] = useState<number | null>(null);

  const [draft, setDraft] = useState<Draft | null>(() => {
    try {
      const d = JSON.parse(storage.get(draftKey(props.slideId)) ?? 'null') as Draft | null;
      return d && d.baseUpdatedAt === props.updatedAt ? d : null;
    } catch {
      return null;
    }
  });

  const byId = useMemo(() => new Map(doc.layers.map((l) => [l.id, l])), [doc.layers]);
  const selectedLayers = selected.map((id) => byId.get(id)).filter(Boolean) as EditorLayer[];
  // The selection follows the layers that still exist (after undo, delete…).
  const liveSelected = selectedLayers.map((l) => l.id);
  if (liveSelected.length !== selected.length) setSelected(liveSelected);

  const zoomBy = useCallback(
    (f: number) => setZoomMode((z) => Math.min(4, Math.max(0.05, (z === 'fit' ? fitZoom : z) * f))),
    [fitZoom],
  );

  // ── Document changes ──────────────────────────────────────────────────────

  const apply = useCallback(
    (update: (d: EditorDoc) => EditorDoc, mergeKey?: string) =>
      dispatch({ type: 'set', update, mergeKey }),
    [],
  );
  const gestures: CanvasGestures = useMemo(
    () =>
      canEdit
        ? {
            begin: () => dispatch({ type: 'begin' }),
            preview: (update) => dispatch({ type: 'set', update, transient: true }),
            end: () => dispatch({ type: 'end' }),
          }
        : { begin: () => undefined, preview: () => undefined, end: () => undefined },
    [canEdit],
  );

  const center = (): Point => ({ x: doc.canvas.width / 2, y: doc.canvas.height / 2 });
  const rectAt = (at: Point, w: number, h: number): Rect => ({
    x: at.x - w / 2,
    y: at.y - h / 2,
    w,
    h,
  });

  const insert = (layer: EditorLayer, edit = false) => {
    apply((d) => addLayers(d, [layer]));
    setSelected([layer.id]);
    if (edit) setEditingId(layer.id);
  };

  const addMedia = (m: RenderMediaDto) => setMedia((prev) => ({ ...prev, [m.id]: m }));

  const loadSlide = async (id: number) => {
    const rd = await apiFetch<RenderDataDto>(`/api/slides/${id}/render-data`);
    setSlides((prev) => ({ ...prev, ...rd.slides, [rd.slide.id]: rd.slide }));
    setMedia((prev) => ({ ...prev, ...rd.media }));
    return rd.slide;
  };

  /** Default content of a type; images, videos and slides are chosen first. */
  const withContent = (
    type: LayerType,
    done: (content: LayerContent, aspect: number | null) => void,
  ) => {
    switch (type) {
      case 'image':
      case 'video':
        setMediaPick({
          kind: type,
          apply: (m) => {
            const base =
              type === 'image'
                ? imageConfigSchema.parse({ mediaId: m.id })
                : videoConfigSchema.parse({ mediaId: m.id, loop: true });
            done(
              { type, ...base } as LayerContent,
              m.width && m.height ? m.width / m.height : null,
            );
          },
        });
        return;
      case 'slide':
        setSlidePick({
          apply: (slideId) => {
            void loadSlide(slideId).then(
              (s) => {
                const aspect =
                  s.type === 'composition'
                    ? (s.config as CompositionConfig).canvas.width /
                      (s.config as CompositionConfig).canvas.height
                    : null;
                done({ type: 'slide', slideId }, aspect);
              },
              (err: unknown) => toast.error(errorMessage(err)),
            );
          },
        });
        return;
      case 'widget':
        done({ type: 'widget', ...defaultWidgetConfig('clock') } as LayerContent, null);
        return;
      case 'frame':
        done(
          { type: 'frame', ...frameConfigSchema.parse({ url: 'https://example.com' }), url: '' },
          null,
        );
        return;
      case 'text':
        done(textContentSchema.parse({ type: 'text', html: t('layerTypes.text') }), null);
        return;
      case 'shape':
        done(shapeContentSchema.parse({ type: 'shape' }), 1);
        return;
    }
  };

  const defaultSize = (type: LayerType, aspect: number | null): [number, number] => {
    const { width: cw, height: ch } = doc.canvas;
    if (type === 'text') return [cw * 0.5, ch * 0.15];
    if (type === 'widget') return [cw * 0.3, ch * 0.25];
    if (aspect) {
      let w = cw * (type === 'shape' ? 0.15 : 0.4);
      let h = w / aspect;
      if (h > ch * 0.6) {
        h = ch * 0.6;
        w = h * aspect;
      }
      return [w, h];
    }
    return [cw * 0.4, ch * 0.4];
  };

  const addContent = (type: LayerType, at: Point = center()) => {
    if (!canEdit) return;
    withContent(type, (content, aspect) => {
      const [w, h] = defaultSize(type, aspect);
      insert(makeLayer(content, rectAt(at, w, h)), type === 'text');
    });
  };

  const replaceContent = (id: string, type: LayerType) => {
    withContent(type, (content) => {
      apply((d) => patchLayers(d, [id], (l) => ({ ...l, content, name: '' })));
      if (type === 'text') setEditingId(id);
    });
  };

  /**
   * Double click: texts are typed on the canvas; for other layers it jumps to the main
   * field in the properties panel (e.g. the Text widget's text).
   */
  const editLayer = (id: string | null) => {
    const l = id ? byId.get(id) : undefined;
    if (!l || l.content.type === 'text') {
      setEditingId(id);
      return;
    }
    setEditingId(null);
    requestAnimationFrame(() => {
      // Text fields first (e.g. the widget's text), then the others.
      const scope = '[data-properties] [data-content]';
      const field = [
        `${scope} textarea`,
        `${scope} input[type=text], ${scope} input[type=url], ${scope} input:not([type])`,
        `${scope} select`,
      ]
        .map((sel) => document.querySelector<HTMLElement>(sel))
        .find(Boolean);
      field?.focus();
      if (field instanceof HTMLTextAreaElement) field.select();
    });
  };

  // ── Selection actions ─────────────────────────────────────────────────────

  const removeSelected = () => {
    if (!selected.length) return;
    apply((d) => removeLayers(d, selected));
    setSelected([]);
    setEditingId(null);
  };
  const copy = () => {
    if (!selectedLayers.length) return;
    const clip: Clipboard = { layers: selectedLayers, media, slides };
    storage.set(CLIPBOARD_KEY, JSON.stringify(clip));
  };
  const paste = () => {
    let clip: Clipboard | null = null;
    try {
      clip = JSON.parse(storage.get(CLIPBOARD_KEY) ?? 'null') as Clipboard | null;
    } catch {
      clip = null;
    }
    if (!clip?.layers.length || !canEdit) return;
    const offset = clip.layers.some((l) => byId.has(l.id)) ? 24 : 0;
    // Included slides that would create a cycle are not pasted.
    const forbidden = new Set([...(props.slideId ? [props.slideId] : []), ...props.ancestors]);
    const copies = cloneLayers(
      clip.layers.filter((l) => !(l.content.type === 'slide' && forbidden.has(l.content.slideId))),
      offset,
    );
    setMedia((m) => ({ ...clip.media, ...m }));
    setSlides((s) => ({ ...clip.slides, ...s }));
    apply((d) => addLayers(d, copies));
    setSelected(copies.map((l) => l.id));
  };
  const duplicate = () => {
    if (!selectedLayers.length) return;
    const copies = cloneLayers(selectedLayers, 24);
    apply((d) => addLayers(d, copies));
    setSelected(copies.map((l) => l.id));
  };
  const doArrange = (how: Arrange) => apply((d) => arrange(d, selected, how));
  const doAlign = (mode: AlignMode) => {
    const ls = selectedLayers.filter((l) => !l.locked);
    if (!ls.length) return;
    const ref =
      ls.length > 1
        ? unionRect(ls.map((l) => boundsOf(l, l.rotation)))!
        : { x: 0, y: 0, w: doc.canvas.width, h: doc.canvas.height };
    // Align the box (rotated too), then move the layer accordingly.
    const boxes = ls.map((l) => boundsOf(l, l.rotation));
    const pos = align(boxes, mode, ref);
    apply((d) =>
      patchLayers(
        d,
        ls.map((l) => l.id),
        (l) => {
          const i = ls.findIndex((x) => x.id === l.id);
          return { ...l, x: l.x + pos[i]!.x - boxes[i]!.x, y: l.y + pos[i]!.y - boxes[i]!.y };
        },
      ),
    );
  };
  const doDistribute = (axis: 'x' | 'y') => {
    const ls = selectedLayers.filter((l) => !l.locked);
    const boxes = ls.map((l) => boundsOf(l, l.rotation));
    const pos = distribute(boxes, axis);
    apply((d) =>
      patchLayers(
        d,
        ls.map((l) => l.id),
        (l) => {
          const i = ls.findIndex((x) => x.id === l.id);
          return { ...l, x: l.x + pos[i]!.x - boxes[i]!.x, y: l.y + pos[i]!.y - boxes[i]!.y };
        },
      ),
    );
  };
  const fitToCanvas = () =>
    apply((d) =>
      patchLayers(d, selected, (l) =>
        l.locked ? l : { ...l, x: 0, y: 0, w: d.canvas.width, h: d.canvas.height, rotation: 0 },
      ),
    );
  const toggleLock = () => {
    const lock = selectedLayers.some((l) => !l.locked);
    apply((d) => patchLayers(d, selected, (l) => ({ ...l, locked: lock })));
  };

  const patchCanvas: PropertiesActions['patchCanvas'] = (fn, mergeKey) =>
    apply((d) => {
      const c = fn(d.canvas);
      if (c === d.canvas) return d;
      // When the resolution changes layers stay proportional.
      const sx = c.width / d.canvas.width;
      const sy = c.height / d.canvas.height;
      const layers =
        sx !== 1 || sy !== 1
          ? d.layers.map((l) => ({ ...l, x: l.x * sx, y: l.y * sy, w: l.w * sx, h: l.h * sy }))
          : d.layers;
      return { canvas: c, layers };
    }, mergeKey);

  const actions: PropertiesActions = {
    patchLayer: (id, fn, mergeKey) => apply((d) => patchLayers(d, [id], fn), mergeKey),
    patchCanvas,
    pickMedia: (kind, done) => setMediaPick({ kind, apply: done }),
    pickSlide: (done) =>
      setSlidePick({
        apply: (id) =>
          void loadSlide(id).then(
            () => done(id),
            (err: unknown) => toast.error(errorMessage(err)),
          ),
      }),
    align: doAlign,
    distribute: doDistribute,
    remove: removeSelected,
  };

  // ── Saving ────────────────────────────────────────────────────────────────

  const showErrors = (details: Record<string, string>, layersAtSave: EditorLayer[]) => {
    const byLayer = new Map<string, Record<string, string>>();
    const other: Record<string, string> = {};
    for (const [key, msg] of Object.entries(details)) {
      const m = /^config\.layers\.(\d+)\.(.+)$/.exec(key);
      const layer = m ? layersAtSave[Number(m[1])] : undefined;
      if (layer) byLayer.set(layer.id, { ...byLayer.get(layer.id), [m![2]!]: msg });
      else other[key] = msg;
    }
    setErrors({ byLayer, other });
    const first = [...byLayer.keys()][0];
    if (first) setSelected([first]);
  };

  const save = useMutation({
    mutationFn: (body: SlideInput) =>
      props.slideId
        ? apiFetch<SlideDetailDto>(`/api/slides/${props.slideId}`, { method: 'PUT', body })
        : apiFetch<SlideDetailDto>('/api/slides', { method: 'POST', body }),
  });

  const onSave = () => {
    if (!canEdit || save.isPending) return;
    setEditingId(null);
    const snapshot = { doc, name, durationSec, tags: JSON.stringify(tags) };
    const body = {
      name,
      type: 'composition' as const,
      config: toConfig(doc),
      defaultDurationMs: secToMs(durationSec),
      ...toTagRefs(tags),
    };
    const parsed = slideInputSchema.safeParse(body);
    if (!parsed.success) {
      showErrors(
        Object.fromEntries(
          parsed.error.issues.map((i) => [i.path.map(String).join('.'), i.message]),
        ),
        doc.layers,
      );
      toast.error(t('composition.checkLayers'));
      return;
    }
    save.mutate(body as SlideInput, {
      onSuccess: (detail) => {
        setErrors({ byLayer: new Map(), other: {} });
        setSaved(snapshot);
        storage.remove(draftKey(props.slideId));
        qc.setQueryData(['slide', detail.id], detail);
        void qc.invalidateQueries({ queryKey: ['slides'] });
        toast.success(props.slideId ? t('composition.saved') : t('composition.created'));
        // Navigation waits for the "saved" state to be applied (no leave warning).
        if (!props.slideId) setCreatedId(detail.id);
      },
      onError: (err) => {
        const details = (err as { details?: unknown }).details;
        if (details && typeof details === 'object' && !Array.isArray(details)) {
          showErrors(
            Object.fromEntries(
              Object.entries(details as Record<string, unknown>).map(([k, v]) => [
                k,
                Array.isArray(v) ? String(v[0]) : String(v),
              ]),
            ),
            snapshot.doc.layers,
          );
        }
        toast.error(errorMessage(err));
      },
    });
  };

  // ── Local draft and leaving with changes ──────────────────────────────────

  const latest = useRef({ dirty, doc, name, durationSec });
  useEffect(() => {
    latest.current = { dirty, doc, name, durationSec };
  });
  useEffect(() => {
    if (!canEdit) return;
    const t = setInterval(() => {
      const s = latest.current;
      if (!s.dirty) return;
      const d: Draft = {
        at: Date.now(),
        baseUpdatedAt: props.updatedAt,
        name: s.name,
        durationSec: s.durationSec,
        doc: s.doc,
      };
      storage.set(draftKey(props.slideId), JSON.stringify(d));
    }, DRAFT_INTERVAL_MS);
    return () => clearInterval(t);
  }, [canEdit, props.slideId, props.updatedAt]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const blocker = useBlocker(dirty && !createdId);
  // After useBlocker: the blocker must already know the changes are saved.
  useEffect(() => {
    if (createdId) void navigate(`/admin/slides/${createdId}`, { replace: true });
  }, [createdId, navigate]);

  // ── Shortcuts ─────────────────────────────────────────────────────────────

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => undefined);
  const handleKey = (e: KeyboardEvent) => {
    if (isTyping(e.target) || document.querySelector('dialog[open]') || menu) return;
    const mod = e.ctrlKey || e.metaKey;
    const k = e.key.toLowerCase();
    const run = (fn: () => void) => {
      e.preventDefault();
      fn();
    };
    if (mod && k === 's') return run(onSave);
    if (mod && k === 'z') return run(() => dispatch({ type: e.shiftKey ? 'redo' : 'undo' }));
    if (mod && k === 'y') return run(() => dispatch({ type: 'redo' }));
    if (mod && k === '0') return run(() => setZoomMode('fit'));
    if (mod && (k === '=' || k === '+')) return run(() => zoomBy(1.25));
    if (mod && k === '-') return run(() => zoomBy(0.8));
    if (mod && k === 'a')
      return run(() => setSelected(doc.layers.filter((l) => !l.hidden).map((l) => l.id)));
    if (e.key === 'Escape') return run(() => setSelected([]));
    if (!canEdit) return;
    if (mod && k === 'c') return run(copy);
    if (mod && k === 'x')
      return run(() => {
        copy();
        removeSelected();
      });
    if (mod && k === 'v') return run(paste);
    if (mod && k === 'd') return run(duplicate);
    if (mod && e.key === ']') return run(() => doArrange(e.shiftKey ? 'front' : 'forward'));
    if (mod && e.key === '[') return run(() => doArrange(e.shiftKey ? 'back' : 'backward'));
    if (e.key === 'Delete' || e.key === 'Backspace') return run(removeSelected);
    if (
      e.key === 'Enter' &&
      selectedLayers.length === 1 &&
      selectedLayers[0]!.content.type === 'text'
    ) {
      return run(() => setEditingId(selectedLayers[0]!.id));
    }
    const arrows: Record<string, Point> = {
      ArrowLeft: { x: -1, y: 0 },
      ArrowRight: { x: 1, y: 0 },
      ArrowUp: { x: 0, y: -1 },
      ArrowDown: { x: 0, y: 1 },
    };
    const dir = arrows[e.key];
    if (dir && selected.length) {
      const step = e.shiftKey ? 10 : 1;
      return run(() =>
        apply((d) => moveLayers(d, selected, { x: dir.x * step, y: dir.y * step }), 'nudge'),
      );
    }
  };
  useLayoutEffect(() => {
    keyHandler.current = handleKey;
  });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // ── Context menu ──────────────────────────────────────────────────────────

  const menuItems = (): MenuEntry[] => {
    const has = selected.length > 0;
    const one = selectedLayers.length === 1 ? selectedLayers[0]! : null;
    const alignItems: MenuItem[] = (
      [
        ['left', t('composition.align.left')],
        ['hcenter', t('composition.align.hcenter')],
        ['right', t('composition.align.right')],
        ['top', t('composition.align.top')],
        ['vcenter', t('composition.align.vcenter')],
        ['bottom', t('composition.align.bottom')],
      ] as [AlignMode, string][]
    ).map(([mode, label]) => ({ label, onClick: () => doAlign(mode) }));
    return [
      {
        label: t('composition.menu.cut'),
        shortcut: '⌘X',
        disabled: !has || !canEdit,
        onClick: () => (copy(), removeSelected()),
      },
      { label: t('common.copy'), shortcut: '⌘C', disabled: !has, onClick: copy },
      { label: t('composition.menu.paste'), shortcut: '⌘V', disabled: !canEdit, onClick: paste },
      {
        label: t('common.duplicate'),
        shortcut: '⌘D',
        disabled: !has || !canEdit,
        onClick: duplicate,
      },
      {
        label: t('common.delete'),
        shortcut: t('composition.menu.delKey'),
        danger: true,
        disabled: !has || !canEdit,
        onClick: removeSelected,
      },
      'separator',
      {
        label: t('composition.menu.bringToFront'),
        shortcut: '⇧⌘]',
        disabled: !has || !canEdit,
        onClick: () => doArrange('front'),
      },
      {
        label: t('composition.menu.bringForward'),
        shortcut: '⌘]',
        disabled: !has || !canEdit,
        onClick: () => doArrange('forward'),
      },
      {
        label: t('composition.menu.sendBackward'),
        shortcut: '⌘[',
        disabled: !has || !canEdit,
        onClick: () => doArrange('backward'),
      },
      {
        label: t('composition.menu.sendToBack'),
        shortcut: '⇧⌘[',
        disabled: !has || !canEdit,
        onClick: () => doArrange('back'),
      },
      'separator',
      {
        label:
          selectedLayers.length > 1
            ? t('composition.menu.alignToSelection')
            : t('composition.menu.alignToCanvas'),
        disabled: !has || !canEdit,
        children: alignItems,
      },
      {
        label: t('composition.menu.distribute'),
        disabled: selectedLayers.length < 3 || !canEdit,
        children: [
          { label: t('composition.menu.horizontally'), onClick: () => doDistribute('x') },
          { label: t('composition.menu.vertically'), onClick: () => doDistribute('y') },
        ],
      },
      {
        label: t('composition.menu.fitToCanvas'),
        disabled: !has || !canEdit,
        onClick: fitToCanvas,
      },
      {
        label: t('composition.menu.replaceWith'),
        disabled: !one || !canEdit,
        children: (
          ['image', 'video', 'widget', 'frame', 'text', 'shape', 'slide'] as LayerType[]
        ).map((type) => ({
          label: t(`layerTypes.${type}`),
          disabled: one?.content.type === type,
          onClick: () => one && replaceContent(one.id, type),
        })),
      },
      {
        label: selectedLayers.some((l) => !l.locked)
          ? t('composition.menu.lock')
          : t('composition.menu.unlock'),
        disabled: !has || !canEdit,
        onClick: toggleLock,
      },
    ];
  };

  // ── Grid ──────────────────────────────────────────────────────────────────

  const gridTarget = selectedLayers.length === 1 ? selectedLayers[0]! : null;
  const gridArea: Rect = gridTarget
    ? { x: gridTarget.x, y: gridTarget.y, w: gridTarget.w, h: gridTarget.h }
    : { x: 0, y: 0, w: doc.canvas.width, h: doc.canvas.height };

  const createGrid = (cells: Rect[]) => {
    const placeholder = shapeContentSchema.parse({
      type: 'shape',
      fill: '#ffffff',
      stroke: '#858796',
      strokeWidth: Math.max(2, Math.round(doc.canvas.width / 640)),
      dashed: true,
    });
    const layers = cells.map((c, i) => ({
      ...makeLayer(
        { ...placeholder, fill: 'transparent' },
        c,
        t('composition.cellName', { n: i + 1 }),
      ),
    }));
    apply((d) => addLayers(d, layers));
    setSelected(layers.map((l) => l.id));
  };

  // ── Interface ─────────────────────────────────────────────────────────────

  const forbiddenSlides = useMemo(
    () => new Set([...(props.slideId ? [props.slideId] : []), ...props.ancestors]),
    [props.slideId, props.ancestors],
  );
  const errorIds = useMemo(() => new Set(errors.byLayer.keys()), [errors.byLayer]);
  const env = useMemo(() => ({ now: Date.now, timezone }), [timezone]);
  const nameError = errors.other.name;

  return (
    <RenderEnvProvider value={env}>
      <div className="fixed inset-0 z-40 flex flex-col bg-gray-100 max-lg:hidden">
        {/* Top bar */}
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border bg-white px-3 shadow-sm">
          <Link
            to="/admin/slides"
            className="flex items-center gap-1 rounded-default px-2 py-1.5 text-sm text-gray-600 hover:bg-gray-100"
          >
            <ArrowLeft className="size-4" aria-hidden /> {t('nav.slides')}
          </Link>
          <div className="h-6 w-px bg-border" />
          <input
            aria-label={t('composition.nameAria')}
            value={name}
            placeholder={t('composition.nameAria')}
            onChange={(e) => setName(e.target.value)}
            readOnly={!canEdit}
            className={cn(
              'w-64 rounded-default border border-transparent px-2 py-1 text-lg font-bold text-gray-800 hover:border-gray-300 focus:border-focus focus:outline-none',
              nameError && 'border-danger',
            )}
            title={nameError}
          />
          <div className="h-6 w-px bg-border" />
          <ToolButton
            icon={Undo2}
            label={t('composition.undo')}
            disabled={!history.past.length || !canEdit}
            onClick={() => dispatch({ type: 'undo' })}
          />
          <ToolButton
            icon={Redo2}
            label={t('composition.redo')}
            disabled={!history.future.length || !canEdit}
            onClick={() => dispatch({ type: 'redo' })}
          />
          <div className="h-6 w-px bg-border" />
          <ToolButton icon={Minus} label={t('composition.zoomOut')} onClick={() => zoomBy(0.8)} />
          <Select
            aria-label="Zoom"
            value={zoomMode === 'fit' ? 'fit' : String(zoomMode)}
            onChange={(e) => setZoomMode(e.target.value === 'fit' ? 'fit' : Number(e.target.value))}
            className="w-40 py-1 text-sm"
          >
            <option value="fit">
              {t('composition.zoomFit', { percent: Math.round(fitZoom * 100) })}
            </option>
            {zoomMode !== 'fit' && !ZOOMS.includes(zoomMode) && (
              <option value={String(zoomMode)}>{Math.round(zoomMode * 100)}%</option>
            )}
            {ZOOMS.map((z) => (
              <option key={z} value={String(z)}>
                {z * 100}%
              </option>
            ))}
          </Select>
          <ToolButton icon={Plus} label={t('composition.zoomIn')} onClick={() => zoomBy(1.25)} />
          <div className="h-6 w-px bg-border" />
          <ToolButton
            icon={Grid3x3}
            label={
              gridStep ? t('composition.gridOn', { step: gridStep }) : t('composition.showGrid')
            }
            active={!!gridStep}
            onClick={() => setGridStep((g) => (g ? null : 8))}
          />
          {gridStep && (
            <Select
              aria-label={t('composition.gridStep')}
              value={String(gridStep)}
              onChange={(e) => setGridStep(Number(e.target.value))}
              className="w-24 py-1 text-sm"
            >
              {GRID_STEPS.map((s) => (
                <option key={s} value={s}>
                  {s} px
                </option>
              ))}
            </Select>
          )}
          <ToolButton
            icon={Magnet}
            label={showGuides ? t('composition.guidesOn') : t('composition.guidesOff')}
            active={showGuides}
            onClick={() => setShowGuides((g) => !g)}
          />
          <div className="flex-1" />
          <Button variant="light" icon={Eye} onClick={() => setPreviewOpen(true)}>
            {t('common.preview')}
          </Button>
          {canEdit && (
            <Button variant="info" icon={Save} split loading={save.isPending} onClick={onSave}>
              {t('common.save')}
              {dirty ? ' •' : ''}
            </Button>
          )}
        </header>

        {draft && (
          <div className="flex items-center gap-3 border-b border-warning/40 bg-warning/15 px-4 py-2 text-sm text-gray-800">
            <span className="flex-1">
              {t('composition.draftFound', {
                date: new Intl.DateTimeFormat(locale(), {
                  dateStyle: 'short',
                  timeStyle: 'short',
                  timeZone: timezone,
                }).format(draft.at),
              })}
            </span>
            <Button
              size="sm"
              onClick={() => {
                dispatch({ type: 'set', update: () => draft.doc });
                setName(draft.name);
                setDurationSec(draft.durationSec);
                setDraft(null);
              }}
            >
              {t('composition.restore')}
            </Button>
            <Button
              size="sm"
              variant="light"
              onClick={() => {
                storage.remove(draftKey(props.slideId));
                setDraft(null);
              }}
            >
              {t('composition.discard')}
            </Button>
          </div>
        )}

        <div className="flex min-h-0 flex-1">
          <aside className="flex w-56 shrink-0 flex-col border-r border-border bg-white">
            {canEdit && <Palette onAdd={(t) => addContent(t)} onGrid={() => setGridOpen(true)} />}
            <LayersPanel
              layers={doc.layers}
              selected={selected}
              errorIds={errorIds}
              disabled={!canEdit}
              onSelect={(id, additive) =>
                setSelected((s) =>
                  additive ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id],
                )
              }
              onReorder={(id, index) => apply((d) => reorder(d, id, index))}
              onToggle={(id, key) =>
                apply((d) => patchLayers(d, [id], (l) => ({ ...l, [key]: !l[key] })))
              }
              onRename={(id, value) =>
                apply((d) => patchLayers(d, [id], (l) => ({ ...l, name: value })))
              }
            />
          </aside>

          <main className="min-w-0 flex-1">
            <EditorCanvas
              doc={doc}
              selected={selected}
              onSelect={setSelected}
              zoom={zoom}
              onFitZoom={setFitZoom}
              onZoomBy={zoomBy}
              grid={gridStep}
              showGuides={showGuides}
              media={media}
              slides={slides}
              gestures={gestures}
              editingId={canEdit ? editingId : null}
              onEditText={editLayer}
              onTextCommit={(id, html) =>
                apply(
                  (d) =>
                    patchLayers(d, [id], (l) =>
                      l.content.type === 'text' && l.content.html !== html
                        ? { ...l, content: { ...l.content, html } }
                        : l,
                    ),
                  `text:${id}`,
                )
              }
              onContextMenu={(at) => setMenu({ at })}
              onDropNew={(type, at) => addContent(type, at)}
              errorIds={errorIds}
            />
          </main>

          <aside
            data-properties
            className="w-72 shrink-0 overflow-y-auto border-l border-border bg-white"
          >
            <PropertiesPanel
              doc={doc}
              selected={selectedLayers}
              media={media}
              editingText={!!editingId && selected.includes(editingId)}
              layerErrors={errors.byLayer}
              canvasErrors={errors.other}
              actions={actions}
              meta={{ durationSec, setDurationSec, tags, setTags }}
              disabled={!canEdit}
            />
          </aside>
        </div>
      </div>

      <div className="flex min-h-[60vh] flex-col items-center justify-center gap-3 p-8 text-center lg:hidden">
        <p className="text-lg font-bold text-gray-700">{t('composition.needsLargerScreen')}</p>
        <p className="text-sm text-gray-500">{t('composition.needs1024')}</p>
      </div>

      {menu && <ContextMenu at={menu.at} items={menuItems()} onClose={() => setMenu(null)} />}

      {mediaPick && (
        <MediaPicker
          open
          kind={mediaPick.kind}
          onClose={() => setMediaPick(null)}
          onPick={(m) => {
            const r = toRenderMedia(m);
            addMedia(r);
            mediaPick.apply(r);
            setMediaPick(null);
          }}
        />
      )}
      <SlidePickModal
        open={!!slidePick}
        onClose={() => setSlidePick(null)}
        exclude={forbiddenSlides}
        onPick={(s) => slidePick?.apply(s.id)}
      />
      <GridToolModal
        open={gridOpen}
        onClose={() => setGridOpen(false)}
        area={gridArea}
        areaLabel={
          gridTarget
            ? t('composition.gridAreaLayer', { name: layerName(gridTarget) })
            : t('composition.gridAreaCanvas')
        }
        onCreate={createGrid}
      />
      {previewOpen && (
        <PreviewOverlay
          doc={doc}
          media={media}
          slides={slides}
          onClose={() => setPreviewOpen(false)}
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
        {t('composition.unsavedMessage')}
      </Modal>
    </RenderEnvProvider>
  );
}

function ToolButton({
  icon: Icon,
  label,
  onClick,
  disabled,
  active,
}: {
  icon: typeof Undo2;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'rounded-default p-1.5 hover:bg-gray-100 disabled:cursor-not-allowed disabled:opacity-40',
        active ? 'bg-primary/10 text-primary' : 'text-gray-600',
      )}
    >
      <Icon className="size-5" />
    </button>
  );
}

/** Full-screen preview with the player's renderer (videos and widgets active). */
function PreviewOverlay({
  doc,
  media,
  slides,
  onClose,
}: {
  doc: EditorDoc;
  media: Record<number, RenderMediaDto>;
  slides: Record<number, RenderSlideDto>;
  onClose: () => void;
}) {
  const config = useMemo(() => {
    const raw = toConfig(doc);
    const parsed = compositionConfigSchema.safeParse(raw);
    return parsed.success ? parsed.data : (raw as CompositionConfig);
  }, [doc]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-[70] bg-black" role="dialog" aria-label={t('common.preview')}>
      <ScaledStage width={doc.canvas.width} height={doc.canvas.height} className="h-full w-full">
        <SlideRenderer
          slide={{ id: 0, type: 'composition', config }}
          slides={slides}
          media={media}
          active
        />
      </ScaledStage>
      <button
        type="button"
        onClick={onClose}
        className="absolute top-4 right-4 flex items-center gap-1 rounded-full bg-white/15 px-3 py-1.5 text-sm text-white backdrop-blur hover:bg-white/25"
      >
        <X className="size-4" aria-hidden /> {t('common.close')} (Esc)
      </button>
    </div>
  );
}
