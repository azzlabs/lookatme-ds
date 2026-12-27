import { isItemValidAt, type ManifestItem } from '@lookatme/shared';

/** Items playable now: valid at the instant and with the slide available. */
export function playableItems(
  items: ManifestItem[],
  at: number,
  hasSlide: (id: number) => boolean,
): ManifestItem[] {
  return items.filter((i) => isItemValidAt(i, at) && hasSlide(i.slideId));
}

/**
 * Next item in the channel's order.
 * - sequential: the one after the last shown (or the first);
 * - shuffle: draws from a "bag" reshuffled on every loop, without repeating the last one.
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
      // Across two loops the same slide is not repeated.
      if (this.bag[0] === lastItemId && this.bag.length > 1) {
        [this.bag[0], this.bag[1]] = [this.bag[1]!, this.bag[0]!];
      }
    }
    const id = this.bag.shift()!;
    return playable.find((i) => i.itemId === id)!;
  }

  /** Previous item in the channel's order (in shuffle mode too). */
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
