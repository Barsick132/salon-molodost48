import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { ApiError, PaginatedList, Pagination } from '../api-responses.js';

describe('shared/api-responses — ApiError', () => {
  it('parses a minimal error', () => {
    const r = ApiError.parse({ error: { code: 'not_found', message: 'Block not found' } });
    expect(r.error.code).toBe('not_found');
    expect(r.error.details).toBeUndefined();
  });

  it('accepts arbitrary details record', () => {
    const r = ApiError.parse({
      error: { code: 'invalid', message: 'Bad', details: { field: 'name', issue: 'too long' } },
    });
    expect(r.error.details?.field).toBe('name');
  });

  it('rejects an error without code or message', () => {
    expect(() => ApiError.parse({ error: { code: 'x' } })).toThrow();
    expect(() => ApiError.parse({ error: { message: 'x' } })).toThrow();
  });
});

describe('shared/api-responses — Pagination', () => {
  it('requires page >= 1', () => {
    expect(() => Pagination.parse({ page: 0, pageSize: 10, total: 0 })).toThrow();
    expect(Pagination.parse({ page: 1, pageSize: 10, total: 0 }).page).toBe(1);
  });

  it('caps pageSize at 200', () => {
    expect(() => Pagination.parse({ page: 1, pageSize: 201, total: 0 })).toThrow();
    expect(Pagination.parse({ page: 1, pageSize: 200, total: 0 }).pageSize).toBe(200);
  });

  it('requires total >= 0', () => {
    expect(() => Pagination.parse({ page: 1, pageSize: 10, total: -1 })).toThrow();
  });

  it('requires integer values', () => {
    expect(() => Pagination.parse({ page: 1.5, pageSize: 10, total: 0 })).toThrow();
  });
});

describe('shared/api-responses — PaginatedList', () => {
  const List = PaginatedList(z.object({ id: z.string(), name: z.string() }));

  it('validates items against the provided schema', () => {
    const r = List.parse({
      items: [
        { id: '1', name: 'A' },
        { id: '2', name: 'B' },
      ],
      pagination: { page: 1, pageSize: 10, total: 2 },
    });
    expect(r.items).toHaveLength(2);
  });

  it('rejects malformed items', () => {
    expect(() =>
      List.parse({
        items: [{ id: 1, name: 'A' }],
        pagination: { page: 1, pageSize: 10, total: 1 },
      }),
    ).toThrow();
  });

  it('accepts an empty items array', () => {
    const r = List.parse({
      items: [],
      pagination: { page: 1, pageSize: 10, total: 0 },
    });
    expect(r.items).toEqual([]);
  });

  it('rejects missing pagination', () => {
    expect(() => List.parse({ items: [] })).toThrow();
  });

  it('rejects non-array items', () => {
    expect(() =>
      List.parse({
        items: 'not-an-array' as unknown as [],
        pagination: { page: 1, pageSize: 10, total: 0 },
      }),
    ).toThrow();
  });
});
