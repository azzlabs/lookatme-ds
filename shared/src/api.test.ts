import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { csvParam, listQuerySchema } from './api.js';

describe('listQuerySchema', () => {
  const schema = listQuerySchema(['name', 'createdAt']);

  it('applica i default', () => {
    expect(schema.parse({})).toEqual({ page: 1, pageSize: 25, sort: 'name', order: 'asc' });
  });

  it('converte i valori della query string', () => {
    expect(
      schema.parse({ page: '3', pageSize: '50', q: '  natale ', sort: 'createdAt', order: 'desc' }),
    ).toEqual({ page: 3, pageSize: 50, q: 'natale', sort: 'createdAt', order: 'desc' });
  });

  it('rifiuta pageSize e sort non ammessi', () => {
    expect(schema.safeParse({ pageSize: '30' }).success).toBe(false);
    expect(schema.safeParse({ sort: 'password' }).success).toBe(false);
    expect(schema.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('csvParam', () => {
  it('divide i valori separati da virgola', () => {
    const schema = csvParam(z.enum(['image', 'video']));
    expect(schema.parse('image, video,')).toEqual(['image', 'video']);
    expect(schema.safeParse('image,pdf').success).toBe(false);
  });
});
