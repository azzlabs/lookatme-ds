import { describe, expect, it } from 'vitest';
import {
  channelInputSchema,
  effectiveDurationMs,
  isItemValidAt,
  playsUntilEnd,
  slugify,
} from './channels.js';

const video = (playUntilEnd: boolean) => ({
  type: 'video' as const,
  config: {
    mediaId: 1,
    fit: 'cover' as const,
    position: 'center',
    background: '#000000',
    muted: true,
    loop: false,
    playUntilEnd,
  },
  defaultDurationMs: 10_000,
});

describe('channels', () => {
  it('creates readable slugs', () => {
    expect(slugify('  Menù Colazione! 2026 ')).toBe('menu-colazione-2026');
    expect(slugify('---')).toBe('');
  });

  it('applies the slideshow layout defaults', () => {
    const c = channelInputSchema.parse({ name: 'Hall', slug: 'hall', layout: 'slideshow' });
    expect(c).toMatchObject({
      background: '#000000',
      layoutOptions: { transition: 'fade', transitionMs: 800 },
    });
    expect(
      channelInputSchema.safeParse({ name: 'X', slug: 'Non Valido', layout: 'slideshow' }).success,
    ).toBe(false);
  });

  it('computes the effective duration', () => {
    expect(effectiveDurationMs({ durationMs: 5000 }, video(true), 30_000)).toBe(5000);
    expect(effectiveDurationMs({ durationMs: null }, video(true), 30_000)).toBe(30_000);
    expect(effectiveDurationMs({ durationMs: null }, video(true), null)).toBe(10_000);
    expect(effectiveDurationMs({ durationMs: null }, video(false), 30_000)).toBe(10_000);
    expect(playsUntilEnd({ durationMs: null }, video(true))).toBe(true);
    expect(playsUntilEnd({ durationMs: 3000 }, video(true))).toBe(false);
  });

  it('evaluates the validity window (end excluded)', () => {
    const item = { validFrom: 1000, validTo: 2000 };
    expect(isItemValidAt(item, 999)).toBe(false);
    expect(isItemValidAt(item, 1000)).toBe(true);
    expect(isItemValidAt(item, 2000)).toBe(false);
    expect(isItemValidAt({ validFrom: null, validTo: null }, 0)).toBe(true);
  });
});
