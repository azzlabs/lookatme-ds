import {
  sanitizeHtml,
  type LayerContent,
  type LayerType,
  type RenderMediaDto,
  type RenderSlideDto,
} from '@lookatme/shared';
import {
  memo,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  CanvasBackground,
  LayerContentView,
} from '../../../../render/composition/CompositionRenderer.js';
import { layerFrameStyle, textBoxStyle } from '../../../../render/composition/style.js';
import {
  boundsOf,
  center,
  HANDLES,
  intersects,
  rectFromPoints,
  resizeRect,
  rotationFor,
  snapLines,
  snapMove,
  unionRect,
  type EditorDoc,
  type EditorLayer,
  type Guides,
  type Handle,
  type Point,
  type Rect,
} from './model.js';
import { setRects } from './ops.js';

export const PALETTE_DRAG_TYPE = 'application/x-lookatme-layer';

export interface CanvasGestures {
  begin: () => void;
  /** Modifica provvisoria durante il gesto (non crea passi di annulla). */
  preview: (update: (doc: EditorDoc) => EditorDoc) => void;
  end: () => void;
}

interface Props {
  doc: EditorDoc;
  selected: string[];
  onSelect: (ids: string[]) => void;
  zoom: number;
  /** Zoom "adatta" calcolato dalla dimensione disponibile. */
  onFitZoom: (z: number) => void;
  onZoomBy: (factor: number) => void;
  grid: number | null;
  showGuides: boolean;
  media: Record<number, RenderMediaDto>;
  slides: Record<number, RenderSlideDto>;
  gestures: CanvasGestures;
  editingId: string | null;
  onEditText: (id: string | null) => void;
  onTextCommit: (id: string, html: string) => void;
  onContextMenu: (at: Point, layerId: string | null) => void;
  onDropNew: (type: LayerType, at: Point) => void;
  /** Livelli con errori di validazione. */
  errorIds: Set<string>;
}

type Gesture =
  | {
      kind: 'pending-move';
      start: Point;
      client: Point;
      ids: string[];
      clicked: string;
      additive: boolean;
    }
  | {
      kind: 'move';
      start: Point;
      rects: Map<string, Rect>;
      box: Rect;
      lines: Guides;
    }
  | {
      kind: 'resize';
      id: string;
      handle: Handle;
      start: Point;
      rect: Rect;
      rotation: number;
      lines: Guides;
    }
  | { kind: 'rotate'; id: string; center: Point }
  | { kind: 'marquee'; start: Point; base: string[] }
  | { kind: 'pan'; client: Point; scroll: Point };

const STAGE_PAD = 48;
const HANDLE_PX = 10;
const DRAG_THRESHOLD_PX = 3;
const DOUBLE_CLICK_MS = 400;

/** Cursore della maniglia, tenendo conto della rotazione del livello. */
function handleCursor(h: Handle, rotation: number): string {
  const angle = (Math.atan2(h.y, h.x) * 180) / Math.PI + rotation;
  const cursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];
  const idx = Math.round((((angle % 180) + 180) % 180) / 45) % 4;
  return cursors[idx]!;
}

export function EditorCanvas(props: Props) {
  const { doc, selected, zoom, gestures } = props;
  const { width: cw, height: ch } = doc.canvas;
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const gesture = useRef<Gesture | null>(null);
  /** Ultima pressione su un livello, per riconoscere il doppio clic. */
  const lastDown = useRef<{ id: string; at: number; x: number; y: number } | null>(null);
  const [guides, setGuides] = useState<Guides>({ x: [], y: [] });
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [viewport, setViewport] = useState({ w: 0, h: 0 });
  const [spaceDown, setSpaceDown] = useState(false);
  const [panning, setPanning] = useState(false);

  // Dimensione disponibile → zoom "adatta".
  const { onFitZoom } = props;
  useLayoutEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const update = () => setViewport({ w: el.clientWidth, h: el.clientHeight });
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!viewport.w || !viewport.h) return;
    onFitZoom(
      Math.max(
        0.05,
        Math.min((viewport.w - STAGE_PAD * 2) / cw, (viewport.h - STAGE_PAD * 2) / ch),
      ),
    );
  }, [viewport, cw, ch, onFitZoom]);

  // Spazio premuto = trascina la vista.
  useEffect(() => {
    const typing = (e: KeyboardEvent) =>
      e.target instanceof HTMLElement &&
      (e.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName));
    const down = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !typing(e)) {
        e.preventDefault();
        setSpaceDown(true);
      }
    };
    const up = (e: KeyboardEvent) => e.code === 'Space' && setSpaceDown(false);
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  // Ctrl/⌘ + rotella = zoom (listener non passivo per poter bloccare lo scroll).
  const { onZoomBy } = props;
  useEffect(() => {
    const el = viewportRef.current;
    if (!el) return;
    const wheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      onZoomBy(e.deltaY < 0 ? 1.1 : 1 / 1.1);
    };
    el.addEventListener('wheel', wheel, { passive: false });
    return () => el.removeEventListener('wheel', wheel);
  }, [onZoomBy]);

  const stageW = cw * zoom;
  const stageH = ch * zoom;
  const sizerW = Math.max(viewport.w, stageW + STAGE_PAD * 2);
  const sizerH = Math.max(viewport.h, stageH + STAGE_PAD * 2);
  const stageLeft = (sizerW - stageW) / 2;
  const stageTop = (sizerH - stageH) / 2;

  const toCanvas = (clientX: number, clientY: number): Point => {
    const r = stageRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / zoom, y: (clientY - r.top) / zoom };
  };

  const byId = new Map(doc.layers.map((l) => [l.id, l]));
  const threshold = 6 / zoom;
  const linesExcluding = (ids: Set<string>) =>
    props.showGuides || props.grid
      ? snapLines(
          doc.canvas,
          props.showGuides
            ? doc.layers
                .filter((l) => !ids.has(l.id) && !l.hidden)
                .map((l) => boundsOf(l, l.rotation))
            : [],
        )
      : { x: [], y: [] };
  const snapOpts = { threshold: props.showGuides ? threshold : 0, grid: props.grid };

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    const target = e.target as HTMLElement;
    if (target.closest('[data-editing]')) return;
    if (e.button === 1 || (e.button === 0 && spaceDown)) {
      e.preventDefault();
      const vp = viewportRef.current!;
      gesture.current = {
        kind: 'pan',
        client: { x: e.clientX, y: e.clientY },
        scroll: { x: vp.scrollLeft, y: vp.scrollTop },
      };
      setPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (e.button !== 0) return;
    const p = toCanvas(e.clientX, e.clientY);
    if (props.editingId) props.onEditText(null);

    const handleEl = target.closest<HTMLElement>('[data-handle]');
    if (handleEl && selected.length === 1) {
      const l = byId.get(selected[0]!);
      if (!l || l.locked) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      gestures.begin();
      if (handleEl.dataset.handle === 'rotate') {
        gesture.current = { kind: 'rotate', id: l.id, center: center(l) };
      } else {
        const [hx, hy] = handleEl.dataset.handle!.split(',').map(Number) as [
          -1 | 0 | 1,
          -1 | 0 | 1,
        ];
        gesture.current = {
          kind: 'resize',
          id: l.id,
          handle: { x: hx, y: hy },
          start: p,
          rect: { x: l.x, y: l.y, w: l.w, h: l.h },
          rotation: l.rotation,
          lines: linesExcluding(new Set([l.id])),
        };
      }
      return;
    }

    const layerEl = target.closest<HTMLElement>('[data-layer-id]');
    const id = layerEl?.dataset.layerId;

    // Doppio clic riconosciuto qui: con la cattura del puntatore il browser non genera
    // `dblclick` in modo affidabile.
    const prev = lastDown.current;
    const now = e.timeStamp;
    lastDown.current = id ? { id, at: now, x: e.clientX, y: e.clientY } : null;
    if (
      id &&
      !e.shiftKey &&
      prev?.id === id &&
      now - prev.at < DOUBLE_CLICK_MS &&
      Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < DRAG_THRESHOLD_PX * 2
    ) {
      lastDown.current = null;
      const l = byId.get(id);
      if (l && !l.locked) {
        e.preventDefault();
        props.onSelect([id]);
        props.onEditText(id);
        return;
      }
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    if (id) {
      let ids = selected;
      if (e.shiftKey) {
        ids = selected.includes(id) ? selected.filter((s) => s !== id) : [...selected, id];
        props.onSelect(ids);
        if (!ids.includes(id)) return;
      } else if (!selected.includes(id)) {
        ids = [id];
        props.onSelect(ids);
      }
      gesture.current = {
        kind: 'pending-move',
        start: p,
        client: { x: e.clientX, y: e.clientY },
        ids,
        clicked: id,
        additive: e.shiftKey,
      };
    } else {
      const base = e.shiftKey ? selected : [];
      if (!e.shiftKey) props.onSelect([]);
      gesture.current = { kind: 'marquee', start: p, base };
    }
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const g = gesture.current;
    if (!g) return;
    const p = toCanvas(e.clientX, e.clientY);
    switch (g.kind) {
      case 'pan': {
        const vp = viewportRef.current!;
        vp.scrollLeft = g.scroll.x - (e.clientX - g.client.x);
        vp.scrollTop = g.scroll.y - (e.clientY - g.client.y);
        return;
      }
      case 'pending-move': {
        if (Math.hypot(e.clientX - g.client.x, e.clientY - g.client.y) < DRAG_THRESHOLD_PX) return;
        const movable = g.ids
          .map((id) => byId.get(id))
          .filter((l) => l && !l.locked) as EditorLayer[];
        if (!movable.length) return;
        gestures.begin();
        const rects = new Map(movable.map((l) => [l.id, { x: l.x, y: l.y, w: l.w, h: l.h }]));
        gesture.current = {
          kind: 'move',
          start: g.start,
          rects,
          box: unionRect(movable.map((l) => boundsOf(l, l.rotation)))!,
          lines: linesExcluding(new Set(rects.keys())),
        };
        onPointerMove(e);
        return;
      }
      case 'move': {
        let dx = p.x - g.start.x;
        let dy = p.y - g.start.y;
        if (e.shiftKey) {
          // Solo orizzontale o verticale.
          if (Math.abs(dx) > Math.abs(dy)) dy = 0;
          else dx = 0;
        }
        const s = snapMove({ ...g.box, x: g.box.x + dx, y: g.box.y + dy }, g.lines, snapOpts);
        dx += s.dx;
        dy += s.dy;
        setGuides(s.guides);
        const next = new Map(
          [...g.rects].map(([id, r]) => [id, { ...r, x: r.x + dx, y: r.y + dy }]),
        );
        gestures.preview((d) => setRects(d, next));
        return;
      }
      case 'resize': {
        const { rect, guides: gd } = resizeRect(
          g.rect,
          g.rotation,
          g.handle,
          { x: p.x - g.start.x, y: p.y - g.start.y },
          {
            keepRatio: e.shiftKey,
            fromCenter: e.altKey,
            lines: props.showGuides ? g.lines : null,
            threshold,
          },
        );
        setGuides(gd);
        gestures.preview((d) => setRects(d, new Map([[g.id, rect]])));
        return;
      }
      case 'rotate': {
        const rotation = rotationFor(g.center, p, e.shiftKey ? 15 : null);
        gestures.preview((d) => ({
          ...d,
          layers: d.layers.map((l) => (l.id === g.id ? { ...l, rotation } : l)),
        }));
        return;
      }
      case 'marquee': {
        const r = rectFromPoints(g.start, p);
        setMarquee(r);
        const hit = doc.layers
          .filter((l) => !l.hidden && !l.locked && intersects(boundsOf(l, l.rotation), r))
          .map((l) => l.id);
        props.onSelect([...new Set([...g.base, ...hit])]);
        return;
      }
    }
  }

  function onPointerUp() {
    const g = gesture.current;
    gesture.current = null;
    setGuides({ x: [], y: [] });
    setMarquee(null);
    setPanning(false);
    // Clic senza trascinamento su un livello di una selezione multipla: resta solo quello.
    if (g?.kind === 'pending-move' && !g.additive && g.ids.length > 1) props.onSelect([g.clicked]);
    if (g && (g.kind === 'move' || g.kind === 'resize' || g.kind === 'rotate')) gestures.end();
  }

  function onContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    const id = (e.target as HTMLElement).closest<HTMLElement>('[data-layer-id]')?.dataset.layerId;
    if (id && !selected.includes(id)) props.onSelect([id]);
    props.onContextMenu({ x: e.clientX, y: e.clientY }, id ?? null);
  }

  const selectedLayers = selected.map((id) => byId.get(id)).filter(Boolean) as EditorLayer[];
  const single = selectedLayers.length === 1 ? selectedLayers[0]! : null;
  const groupBox =
    selectedLayers.length > 1
      ? unionRect(selectedLayers.map((l) => boundsOf(l, l.rotation)))
      : null;

  return (
    <div
      ref={viewportRef}
      className="relative h-full overflow-auto"
      style={{
        backgroundColor: '#d1d3e2',
        backgroundImage:
          'linear-gradient(45deg,#c5c8d6 25%,transparent 25%),linear-gradient(-45deg,#c5c8d6 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#c5c8d6 75%),linear-gradient(-45deg,transparent 75%,#c5c8d6 75%)',
        backgroundSize: '20px 20px',
        backgroundPosition: '0 0,0 10px,10px -10px,-10px 0',
      }}
    >
      <div
        role="application"
        aria-label="Tela della composizione"
        style={{
          position: 'relative',
          width: sizerW,
          height: sizerH,
          cursor: panning ? 'grabbing' : spaceDown ? 'grab' : undefined,
          touchAction: 'none',
          // Trascinando non si deve selezionare il testo dei livelli.
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onContextMenu={onContextMenu}
        onDragOver={(e) => {
          if (e.dataTransfer.types.includes(PALETTE_DRAG_TYPE)) e.preventDefault();
        }}
        onDrop={(e) => {
          const type = e.dataTransfer.getData(PALETTE_DRAG_TYPE) as LayerType;
          if (!type) return;
          e.preventDefault();
          props.onDropNew(type, toCanvas(e.clientX, e.clientY));
        }}
      >
        <div
          ref={stageRef}
          className="shadow-lg"
          style={{
            position: 'absolute',
            left: stageLeft,
            top: stageTop,
            width: stageW,
            height: stageH,
          }}
        >
          {/* Tela alla risoluzione di riferimento, scalata. I contenuti non ricevono eventi. */}
          <div
            style={{
              position: 'absolute',
              left: 0,
              top: 0,
              width: cw,
              height: ch,
              transform: `scale(${zoom})`,
              transformOrigin: '0 0',
              overflow: 'hidden',
              pointerEvents: 'none',
            }}
          >
            <CanvasBackground canvas={doc.canvas} media={props.media} />
            {doc.layers.map((l, i) =>
              l.hidden ? null : (
                <div key={l.id} style={layerFrameStyle(l, l, i + 1)}>
                  {props.editingId === l.id && l.content.type === 'text' ? (
                    <EditableText
                      content={l.content}
                      onCommit={(html) => props.onTextCommit(l.id, html)}
                      onDone={() => props.onEditText(null)}
                    />
                  ) : (
                    <>
                      <LayerContentMemo
                        content={l.content}
                        slides={props.slides}
                        media={props.media}
                      />
                      <div
                        data-layer-id={l.id}
                        style={{
                          position: 'absolute',
                          inset: 0,
                          zIndex: 10,
                          pointerEvents: l.locked ? 'none' : 'auto',
                          cursor: spaceDown ? undefined : 'move',
                        }}
                      />
                    </>
                  )}
                </div>
              ),
            )}
          </div>

          {/* Sovrapposizioni in px dello schermo: selezione, maniglie, guide. */}
          <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
            {props.grid && props.grid * zoom >= 6 && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  backgroundImage:
                    'linear-gradient(to right, rgba(78,115,223,0.18) 1px, transparent 1px), linear-gradient(to bottom, rgba(78,115,223,0.18) 1px, transparent 1px)',
                  backgroundSize: `${props.grid * zoom}px ${props.grid * zoom}px`,
                }}
              />
            )}
            {doc.layers
              .filter((l) => props.errorIds.has(l.id) && !l.hidden)
              .map((l) => (
                <div
                  key={`err-${l.id}`}
                  style={{ ...boxStyle(l, zoom), outline: '2px solid #e74a3b' }}
                />
              ))}
            {selectedLayers.map((l) => (
              <div
                key={`sel-${l.id}`}
                style={{
                  ...boxStyle(l, zoom),
                  outline: `${single ? 2 : 1}px solid ${l.locked ? '#858796' : '#4e73df'}`,
                }}
              >
                {single && !l.locked && props.editingId !== l.id && <SelectionHandles layer={l} />}
              </div>
            ))}
            {groupBox && (
              <div
                style={{
                  position: 'absolute',
                  left: groupBox.x * zoom,
                  top: groupBox.y * zoom,
                  width: groupBox.w * zoom,
                  height: groupBox.h * zoom,
                  outline: '1px dashed #4e73df',
                }}
              />
            )}
            {guides.x.map((x) => (
              <div
                key={`gx-${x}`}
                style={{
                  position: 'absolute',
                  left: x * zoom,
                  top: -STAGE_PAD,
                  bottom: -STAGE_PAD,
                  width: 1,
                  background: '#e83e8c',
                }}
              />
            ))}
            {guides.y.map((y) => (
              <div
                key={`gy-${y}`}
                style={{
                  position: 'absolute',
                  top: y * zoom,
                  left: -STAGE_PAD,
                  right: -STAGE_PAD,
                  height: 1,
                  background: '#e83e8c',
                }}
              />
            ))}
            {marquee && (
              <div
                style={{
                  position: 'absolute',
                  left: marquee.x * zoom,
                  top: marquee.y * zoom,
                  width: marquee.w * zoom,
                  height: marquee.h * zoom,
                  border: '1px solid #4e73df',
                  background: 'rgba(78,115,223,0.12)',
                }}
              />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

const boxStyle = (l: EditorLayer, zoom: number): CSSProperties => ({
  position: 'absolute',
  left: l.x * zoom,
  top: l.y * zoom,
  width: l.w * zoom,
  height: l.h * zoom,
  transform: l.rotation ? `rotate(${l.rotation}deg)` : undefined,
});

function SelectionHandles({ layer }: { layer: EditorLayer }) {
  const half = HANDLE_PX / 2;
  return (
    <>
      {HANDLES.map((h) => (
        <div
          key={`${h.x},${h.y}`}
          data-handle={`${h.x},${h.y}`}
          style={{
            position: 'absolute',
            left: `calc(${((h.x + 1) / 2) * 100}% - ${half}px)`,
            top: `calc(${((h.y + 1) / 2) * 100}% - ${half}px)`,
            width: HANDLE_PX,
            height: HANDLE_PX,
            background: '#fff',
            border: '1.5px solid #4e73df',
            borderRadius: 2,
            pointerEvents: 'auto',
            cursor: handleCursor(h, layer.rotation),
          }}
        />
      ))}
      <div
        style={{
          position: 'absolute',
          left: '50%',
          top: -24,
          width: 1,
          height: 24,
          background: '#4e73df',
        }}
      />
      <div
        data-handle="rotate"
        title="Ruota (Maiusc: a scatti di 15°)"
        style={{
          position: 'absolute',
          left: `calc(50% - 7px)`,
          top: -34,
          width: 14,
          height: 14,
          borderRadius: '50%',
          background: '#fff',
          border: '1.5px solid #4e73df',
          pointerEvents: 'auto',
          cursor: 'grab',
        }}
      />
    </>
  );
}

/** Contenuto dal vivo (widget, frame, video), ridisegnato solo se cambia il contenuto. */
const LayerContentMemo = memo(function LayerContentMemo({
  content,
  slides,
  media,
}: {
  content: LayerContent;
  slides: Record<number, RenderSlideDto>;
  media: Record<number, RenderMediaDto>;
}) {
  return (
    <LayerContentView content={content} slides={slides} media={media} active preview depth={0} />
  );
});

/** Modifica del testo in linea (doppio clic su un livello testo). */
function EditableText({
  content,
  onCommit,
  onDone,
}: {
  content: Extract<LayerContent, { type: 'text' }>;
  onCommit: (html: string) => void;
  onDone: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const initial = useRef(content.html);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.innerHTML = initial.current;
    el.focus();
    // Tutto selezionato: si può scrivere subito sopra.
    const range = document.createRange();
    range.selectNodeContents(el);
    const sel = window.getSelection();
    sel?.removeAllRanges();
    sel?.addRange(range);
    document.execCommand('styleWithCSS', false, 'false');
  }, []);

  return (
    <div
      className="lam-text"
      data-editing
      style={{
        ...textBoxStyle(content),
        pointerEvents: 'auto',
        userSelect: 'text',
        WebkitUserSelect: 'text',
      }}
    >
      <div
        ref={ref}
        contentEditable
        suppressContentEditableWarning
        role="textbox"
        aria-multiline
        aria-label="Testo del livello"
        onBlur={(e) => {
          // I pulsanti della barra di formattazione non devono chiudere la modifica.
          if ((e.relatedTarget as HTMLElement | null)?.closest('[data-text-toolbar]')) return;
          onCommit(sanitizeHtml(ref.current?.innerHTML ?? ''));
          window.getSelection()?.removeAllRanges();
          onDone();
        }}
        onInput={() => onCommit(sanitizeHtml(ref.current?.innerHTML ?? ''))}
        onKeyDown={(e) => {
          e.stopPropagation();
          if (e.key === 'Escape') ref.current?.blur();
        }}
        style={{ minHeight: '1em' }}
      />
    </div>
  );
}
