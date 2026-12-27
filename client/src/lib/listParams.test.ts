import { describe, expect, it } from 'vitest';
import {
  apiQueryString,
  filterParams,
  nextSort,
  parseListState,
  serializeListState,
  type ListDefaults,
} from './listParams.js';

const d: ListDefaults = { sort: 'name', order: 'asc', filterKeys: ['role', 'active'] };

describe('listParams', () => {
  it('reads the parameters from the URL with defaults, ignoring invalid values', () => {
    const s = parseListState(
      new URLSearchParams('q=mario&role=admin,editor&page=3&pageSize=7&order=boh&foo=1'),
      d,
    );
    expect(s).toEqual({
      page: 3,
      pageSize: 25,
      q: 'mario',
      sort: 'name',
      order: 'asc',
      filters: { role: ['admin', 'editor'] },
    });
  });

  it('writes to the URL only what differs from the defaults', () => {
    const s = parseListState(new URLSearchParams(), d);
    expect(serializeListState(s, d).toString()).toBe('');
    const custom = {
      ...s,
      q: ' rossi ',
      page: 2,
      pageSize: 50,
      sort: 'email',
      filters: { role: ['viewer'] },
    };
    expect(serializeListState(custom, d).toString()).toBe(
      'q=rossi&role=viewer&sort=email&order=asc&pageSize=50&page=2',
    );
  });

  it('produces the API query and the filters for bulk actions', () => {
    const s = parseListState(new URLSearchParams('q=x&active=true&page=2'), d);
    expect(apiQueryString(s)).toBe('q=x&active=true&page=2&pageSize=25&sort=name&order=asc');
    expect(filterParams(s)).toEqual({ q: 'x', active: 'true' });
  });

  it('cycles the sorting asc → desc → default', () => {
    expect(nextSort({ sort: 'name', order: 'asc' }, 'email', d)).toEqual({
      sort: 'email',
      order: 'asc',
    });
    expect(nextSort({ sort: 'email', order: 'asc' }, 'email', d)).toEqual({
      sort: 'email',
      order: 'desc',
    });
    expect(nextSort({ sort: 'email', order: 'desc' }, 'email', d)).toEqual({
      sort: 'name',
      order: 'asc',
    });
  });
});
