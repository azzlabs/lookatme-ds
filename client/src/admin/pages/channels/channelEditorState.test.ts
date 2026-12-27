import type { SlideDto } from '@lookatme/shared';
import { describe, expect, it } from 'vitest';
import { applyDuration, fromSlide, itemDuration, totalDuration } from './channelEditorState.js';

const slide = (
  id: number,
  type: 'image' | 'video',
  mediaDurationMs: number | null = null,
): SlideDto => ({
  id,
  name: `S${id}`,
  type,
  config:
    type === 'video'
      ? {
          mediaId: id,
          fit: 'cover',
          position: 'center',
          background: '#000000',
          muted: true,
          loop: false,
          playUntilEnd: true,
        }
      : { mediaId: id, fit: 'cover', position: 'center', background: '#000000' },
  defaultDurationMs: 10_000,
  thumbUrl: null,
  importId: null,
  tags: [],
  media: { id, kind: type, url: '', width: null, height: null, durationMs: mediaDurationMs },
  createdAt: 0,
  updatedAt: 0,
});

describe('channel editor', () => {
  it('"Apply to all" skips videos that play until the end, unless asked', () => {
    const items = [fromSlide(slide(1, 'image')), fromSlide(slide(2, 'video', 42_000))];
    const a = applyDuration(items, 5000, null, false);
    expect(a.map((i) => i.durationMs)).toEqual([5000, null]);
    expect(a.map(itemDuration)).toEqual([5000, 42_000]);
    const b = applyDuration(items, 5000, null, true);
    expect(b.map(itemDuration)).toEqual([5000, 5000]);
  });

  it('applies only to the selected items and computes the loop duration', () => {
    const items = [
      fromSlide(slide(1, 'image')),
      fromSlide(slide(2, 'image')),
      fromSlide(slide(3, 'image')),
    ];
    const a = applyDuration(items, 3000, new Set([items[1]!.key]), false);
    expect(a.map(itemDuration)).toEqual([10_000, 3000, 10_000]);
    expect(totalDuration([{ ...a[0]!, isEnabled: false }, a[1]!, a[2]!])).toBe(13_000);
  });
});
