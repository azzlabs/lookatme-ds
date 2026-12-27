import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { csvParam, listQuerySchema } from './api.js';

describe('listQuerySchema', () => {
  const schema = listQuerySchema(['name', 'createdAt']);

  it('applies the defaults', () => {
    expect(schema.parse({})).toEqual({ page: 1, pageSize: 25, sort: 'name', order: 'asc' });
  });

  it('converts the query string values', () => {
    expect(
      schema.parse({ page: '3', pageSize: '50', q: '  natale ', sort: 'createdAt', order: 'desc' }),
    ).toEqual({ page: 3, pageSize: 50, q: 'natale', sort: 'createdAt', order: 'desc' });
  });

  it('rejects pageSize and sort values that are not allowed', () => {
    expect(schema.safeParse({ pageSize: '30' }).success).toBe(false);
    expect(schema.safeParse({ sort: 'password' }).success).toBe(false);
    expect(schema.safeParse({ page: '0' }).success).toBe(false);
  });
});

describe('csvParam', () => {
  it('splits comma-separated values', () => {
    const schema = csvParam(z.enum(['image', 'video']));
    expect(schema.parse('image, video,')).toEqual(['image', 'video']);
    expect(schema.safeParse('image,pdf').success).toBe(false);
  });
});
