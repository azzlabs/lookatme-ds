import { newLayerId, type EditorDoc, type EditorLayer, type Point, type Rect } from './model.js';

/** Operazioni pure sul documento dell'editor (restituiscono un nuovo documento). */

export function patchLayers(
  doc: EditorDoc,
  ids: Iterable<string>,
  fn: (l: EditorLayer) => EditorLayer,
): EditorDoc {
  const set = new Set(ids);
  if (!set.size) return doc;
  let changed = false;
  const layers = doc.layers.map((l) => {
    if (!set.has(l.id)) return l;
    const next = fn(l);
    if (next !== l) changed = true;
    return next;
  });
  return changed ? { ...doc, layers } : doc;
}

export const setRects = (doc: EditorDoc, rects: Map<string, Rect>) =>
  patchLayers(doc, rects.keys(), (l) => ({ ...l, ...rects.get(l.id)! }));

export const addLayers = (doc: EditorDoc, layers: EditorLayer[]): EditorDoc =>
  layers.length ? { ...doc, layers: [...doc.layers, ...layers] } : doc;

export function removeLayers(doc: EditorDoc, ids: Iterable<string>): EditorDoc {
  const set = new Set(ids);
  const layers = doc.layers.filter((l) => !set.has(l.id));
  return layers.length === doc.layers.length ? doc : { ...doc, layers };
}

/** Sposta i livelli non bloccati. */
export const moveLayers = (doc: EditorDoc, ids: Iterable<string>, d: Point): EditorDoc =>
  d.x || d.y
    ? patchLayers(doc, ids, (l) => (l.locked ? l : { ...l, x: l.x + d.x, y: l.y + d.y }))
    : doc;

export type Arrange = 'front' | 'forward' | 'backward' | 'back';

/** Cambia l'ordine di disegno dei livelli indicati, mantenendo il loro ordine relativo. */
export function arrange(doc: EditorDoc, ids: Iterable<string>, how: Arrange): EditorDoc {
  const set = new Set(ids);
  if (!set.size) return doc;
  const list = [...doc.layers];
  if (how === 'front' || how === 'back') {
    const moving = list.filter((l) => set.has(l.id));
    const rest = list.filter((l) => !set.has(l.id));
    return { ...doc, layers: how === 'front' ? [...rest, ...moving] : [...moving, ...rest] };
  }
  if (how === 'forward') {
    for (let i = list.length - 2; i >= 0; i--) {
      if (set.has(list[i]!.id) && !set.has(list[i + 1]!.id)) {
        [list[i], list[i + 1]] = [list[i + 1]!, list[i]!];
      }
    }
  } else {
    for (let i = 1; i < list.length; i++) {
      if (set.has(list[i]!.id) && !set.has(list[i - 1]!.id)) {
        [list[i], list[i - 1]] = [list[i - 1]!, list[i]!];
      }
    }
  }
  return { ...doc, layers: list };
}

/** Porta un livello in una posizione precisa dell'ordine di disegno. */
export function reorder(doc: EditorDoc, id: string, toIndex: number): EditorDoc {
  const from = doc.layers.findIndex((l) => l.id === id);
  if (from === -1 || from === toIndex) return doc;
  const list = [...doc.layers];
  const [item] = list.splice(from, 1);
  list.splice(Math.max(0, Math.min(toIndex, list.length)), 0, item!);
  return { ...doc, layers: list };
}

/** Copie dei livelli con nuovi id, spostate di `offset`. */
export function cloneLayers(layers: EditorLayer[], offset: number): EditorLayer[] {
  return layers.map((l) => ({
    ...structuredClone(l),
    id: newLayerId(),
    x: l.x + offset,
    y: l.y + offset,
    locked: false,
  }));
}
