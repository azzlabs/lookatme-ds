import { isItemValidAt, type ManifestItem } from '@lookatme/shared';

/** Elementi riproducibili adesso: validi nell'istante e con la slide disponibile. */
export function playableItems(
  items: ManifestItem[],
  at: number,
  hasSlide: (id: number) => boolean,
): ManifestItem[] {
  return items.filter((i) => isItemValidAt(i, at) && hasSlide(i.slideId));
}

/**
 * Prossimo elemento nell'ordine del canale.
 * - sequenziale: quello dopo l'ultimo mostrato (o il primo);
 * - casuale: estrae da un "sacchetto" rimescolato a ogni giro, senza ripetere l'ultimo.
 */
export class Sequencer {
  private bag: number[] = [];

  constructor(
    private readonly order: 'sequential' | 'shuffle',
    private readonly random: () => number = Math.random,
  ) {}

  next(playable: ManifestItem[], lastItemId: number | null): ManifestItem | null {
    if (!playable.length) return null;
    if (this.order === 'sequential' || playable.length === 1) {
      const idx = playable.findIndex((i) => i.itemId === lastItemId);
      return playable[(idx + 1) % playable.length]!;
    }
    const ids = new Set(playable.map((i) => i.itemId));
    this.bag = this.bag.filter((id) => ids.has(id));
    if (!this.bag.length) {
      this.bag = shuffle(
        playable.map((i) => i.itemId),
        this.random,
      );
      // A cavallo di due giri non si ripete la stessa slide.
      if (this.bag[0] === lastItemId && this.bag.length > 1) {
        [this.bag[0], this.bag[1]] = [this.bag[1]!, this.bag[0]!];
      }
    }
    const id = this.bag.shift()!;
    return playable.find((i) => i.itemId === id)!;
  }

  /** Elemento precedente nell'ordine del canale (anche in modalità casuale). */
  prev(playable: ManifestItem[], currentItemId: number | null): ManifestItem | null {
    if (!playable.length) return null;
    const idx = playable.findIndex((i) => i.itemId === currentItemId);
    return playable[(idx - 1 + playable.length) % playable.length]!;
  }
}

function shuffle<T>(arr: T[], random: () => number): T[] {
  const out = [...arr];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}
