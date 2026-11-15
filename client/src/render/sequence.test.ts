import type { ManifestItem } from '@lookatme/shared';
import { describe, expect, it } from 'vitest';
import { playableItems, Sequencer } from './sequence.js';

const item = (itemId: number, extra: Partial<ManifestItem> = {}): ManifestItem => ({
  itemId,
  slideId: itemId,
  durationMs: 1000,
  untilEnd: false,
  validFrom: null,
  validTo: null,
  ...extra,
});

describe('sequenza delle slide', () => {
  it('filtra per validità e slide disponibili', () => {
    const items = [item(1), item(2, { validFrom: 500 }), item(3, { validTo: 100 }), item(4)];
    expect(playableItems(items, 200, (id) => id !== 4).map((i) => i.itemId)).toEqual([1]);
    expect(playableItems(items, 600, () => true).map((i) => i.itemId)).toEqual([1, 2, 4]);
  });

  it("ordine sequenziale con ritorno all'inizio e indietro", () => {
    const s = new Sequencer('sequential');
    const items = [item(1), item(2), item(3)];
    expect(s.next(items, null)?.itemId).toBe(1);
    expect(s.next(items, 1)?.itemId).toBe(2);
    expect(s.next(items, 3)?.itemId).toBe(1);
    expect(s.next(items, 99)?.itemId).toBe(1);
    expect(s.prev(items, 1)?.itemId).toBe(3);
  });

  it('ordine casuale: ogni slide una volta per giro, mai due volte di fila', () => {
    let seed = 7;
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const s = new Sequencer('shuffle', random);
    const items = [item(1), item(2), item(3), item(4)];
    let last: number | null = null;
    const seen: number[] = [];
    for (let i = 0; i < 40; i++) {
      const n: number = s.next(items, last)!.itemId;
      expect(n).not.toBe(last);
      seen.push(n);
      last = n;
    }
    for (let round = 0; round < 10; round++) {
      expect(new Set(seen.slice(round * 4, round * 4 + 4)).size).toBe(4);
    }
  });
});
