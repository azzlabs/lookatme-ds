import { describe, expect, it } from 'vitest';
import { screenKeyFromPath } from './screenKey.js';

describe('screenKeyFromPath', () => {
  it('estrae la chiave', () => {
    expect(screenKeyFromPath('/play/Ab3_x-9')).toBe('Ab3_x-9');
    expect(screenKeyFromPath('/play/Ab3/')).toBe('Ab3');
  });

  it('rifiuta percorsi non validi', () => {
    expect(screenKeyFromPath('/play/')).toBeNull();
    expect(screenKeyFromPath('/play/a/b')).toBeNull();
    expect(screenKeyFromPath('/admin')).toBeNull();
  });
});
