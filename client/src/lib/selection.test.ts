import { describe, expect, it } from 'vitest';
import {
  emptySelection,
  isSelected,
  pageSelectionState,
  selectedCount,
  selectionReducer as r,
  toBulkSelection,
} from './selection.js';

const page = [1, 2, 3, 4, 5];

describe('selezione', () => {
  it('seleziona singoli elementi e intervalli con shift', () => {
    let s = r(emptySelection, { type: 'toggle', id: 2, pageIds: page });
    s = r(s, { type: 'toggle', id: 4, shift: true, pageIds: page });
    expect(page.filter((id) => isSelected(s, id))).toEqual([2, 3, 4]);
    expect(pageSelectionState(s, page)).toBe('some');
  });

  it('seleziona e deseleziona la pagina', () => {
    let s = r(emptySelection, { type: 'togglePage', pageIds: page });
    expect(pageSelectionState(s, page)).toBe('all');
    s = r(s, { type: 'togglePage', pageIds: page });
    expect(selectedCount(s, 100)).toBe(0);
  });

  it('"tutti i risultati" con esclusioni', () => {
    let s = r(emptySelection, { type: 'selectAll' });
    s = r(s, { type: 'toggle', id: 3, pageIds: page });
    expect(selectedCount(s, 132)).toBe(131);
    expect(isSelected(s, 3)).toBe(false);
    expect(isSelected(s, 999)).toBe(true);
    expect(toBulkSelection(s, { role: 'admin' })).toEqual({
      filter: { role: 'admin' },
      excludeIds: [3],
    });
  });

  it('la selezione per id resta valida su più pagine', () => {
    let s = r(emptySelection, { type: 'toggle', id: 1, pageIds: page });
    s = r(s, { type: 'toggle', id: 42, pageIds: [41, 42] });
    expect(toBulkSelection(s, {})).toEqual({ ids: [1, 42] });
    expect(r(s, { type: 'clear' })).toBe(emptySelection);
  });
});
