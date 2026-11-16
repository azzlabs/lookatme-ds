import { describe, expect, it } from 'vitest';
import { HISTORY_LIMIT, historyReducer, initHistory, type History } from './history.js';

const set = (h: History<number>, v: number, extra = {}) =>
  historyReducer(h, { type: 'set', update: () => v, ...extra });

describe('cronologia', () => {
  it('annulla e ripeti', () => {
    let h = initHistory(0);
    h = set(h, 1);
    h = set(h, 2);
    h = historyReducer(h, { type: 'undo' });
    expect(h.present).toBe(1);
    h = historyReducer(h, { type: 'redo' });
    expect(h.present).toBe(2);
    h = historyReducer(h, { type: 'undo' });
    h = set(h, 5);
    expect(h.future).toEqual([]);
    expect(h.past).toEqual([0, 1]);
  });

  it('un gesto è un solo passo', () => {
    let h = initHistory(0);
    h = historyReducer(h, { type: 'begin' });
    for (let i = 1; i <= 20; i++) h = set(h, i, { transient: true });
    h = historyReducer(h, { type: 'end' });
    expect(h.present).toBe(20);
    expect(h.past).toEqual([0]);
    // Gesto senza modifiche: nessun passo.
    h = historyReducer(h, { type: 'begin' });
    h = historyReducer(h, { type: 'end' });
    expect(h.past).toEqual([0]);
  });

  it('fonde le modifiche ravvicinate con la stessa chiave', () => {
    let h = initHistory(0);
    h = set(h, 1, { mergeKey: 'x', at: 1000 });
    h = set(h, 12, { mergeKey: 'x', at: 1500 });
    h = set(h, 123, { mergeKey: 'x', at: 1900 });
    expect(h.past).toEqual([0]);
    h = set(h, 9, { mergeKey: 'x', at: 5000 });
    h = set(h, 7, { mergeKey: 'y', at: 5100 });
    expect(h.past).toEqual([0, 123, 9]);
  });

  it('tiene al massimo le ultime versioni', () => {
    let h = initHistory(0);
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) h = set(h, i);
    expect(h.past).toHaveLength(HISTORY_LIMIT);
    expect(h.past[0]).toBe(20);
  });
});
