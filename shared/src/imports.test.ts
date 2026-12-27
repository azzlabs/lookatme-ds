import { describe, expect, it } from 'vitest';
import { formatSlideName, naturalCompare, parsePageRanges, stripExtension } from './imports.js';
import { slideInputSchema, formatDuration } from './slides.js';
import { tagColor, TAG_PALETTE } from './tags.js';

describe('parsePageRanges', () => {
  it('all pages if empty', () => {
    expect(parsePageRanges('', 3)).toEqual([1, 2, 3]);
  });
  it('ranges and single pages, sorted and without duplicates', () => {
    expect(parsePageRanges('8, 1-3, 2, 10-12', 11)).toEqual([1, 2, 3, 8, 10, 11]);
  });
  it('rejects invalid ranges', () => {
    expect(() => parsePageRanges('3-1', 5)).toThrow();
    expect(() => parsePageRanges('a', 5)).toThrow();
    expect(() => parsePageRanges('9-10', 5)).toThrow(/No valid pages/);
  });
});

describe('names', () => {
  it('builds the slide name from the pattern', () => {
    expect(
      formatSlideName('{name} — p. {page}', {
        name: 'Listino',
        page: 3,
        index: 3,
        date: '15/11/2026',
      }),
    ).toBe('Listino — p. 3');
    expect(formatSlideName('{filename}', { name: 'X', filename: '', index: 1, date: '' })).toBe(
      'X',
    );
  });
  it('strips the extension and sorts naturally', () => {
    expect(stripExtension('foto.vacanze.JPG')).toBe('foto.vacanze');
    expect(['img10.jpg', 'img2.jpg', 'Img1.jpg'].sort(naturalCompare)).toEqual([
      'Img1.jpg',
      'img2.jpg',
      'img10.jpg',
    ]);
  });
});

describe('slides', () => {
  it('validates the config by type and applies the defaults', () => {
    const parsed = slideInputSchema.parse({ name: 'A', type: 'image', config: { mediaId: 3 } });
    expect(parsed).toMatchObject({
      defaultDurationMs: 10_000,
      tagIds: [],
      config: { mediaId: 3, fit: 'cover', background: '#000000' },
    });
    expect(
      slideInputSchema.safeParse({
        name: 'B',
        type: 'frame',
        config: { url: 'javascript:alert(1)' },
      }).success,
    ).toBe(false);
  });
  it('formats durations', () => {
    expect(formatDuration(10_000, 'en')).toBe('10 s');
    expect(formatDuration(7_500, 'en')).toBe('7.5 s');
    expect(formatDuration(7_500, 'it')).toBe('7,5 s');
    expect(formatDuration(90_000, 'en')).toBe('1 min 30 s');
    expect(formatDuration(3_600_000, 'it')).toBe('1 h');
  });
});

describe('tagColor', () => {
  it('uses the set color or a stable one from the palette', () => {
    expect(tagColor('x', '#123456')).toBe('#123456');
    expect(tagColor('Listino')).toBe(tagColor('listino'));
    expect(TAG_PALETTE).toContain(tagColor('Listino'));
  });
});
