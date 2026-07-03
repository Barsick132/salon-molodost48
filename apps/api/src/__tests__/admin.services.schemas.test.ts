import { describe, expect, it } from 'vitest';
import {
  CategoryCreate,
  CategoryReorder,
  CategoryUpdate,
  ServiceCreate,
  ServiceReorder,
  ServiceUpdate,
} from '../routes/admin.services.js';

describe('api/routes/admin.services — CategoryCreate', () => {
  it('accepts a minimal category', () => {
    const r = CategoryCreate.parse({ name: 'Стрижки', slug: 'strizhki' });
    expect(r.icon).toBe('');
    expect(r.description).toBe('');
    expect(r.order).toBe(0);
    expect(r.isActive).toBe(true);
  });

  it('requires the slug to match /^[a-z0-9-]+$/', () => {
    expect(() => CategoryCreate.parse({ name: 'X', slug: 'NOT_VALID' })).toThrow();
    expect(() => CategoryCreate.parse({ name: 'X', slug: 'with spaces' })).toThrow();
    expect(() => CategoryCreate.parse({ name: 'X', slug: 'under_score' })).toThrow();
    expect(CategoryCreate.parse({ name: 'X', slug: 'good-slug-9' })).toBeDefined();
  });

  it('caps name at 80 chars', () => {
    expect(() => CategoryCreate.parse({ name: 'x'.repeat(81), slug: 'ok' })).toThrow();
  });

  it('caps slug at 80 chars', () => {
    expect(() => CategoryCreate.parse({ name: 'X', slug: 'a'.repeat(81) })).toThrow();
  });

  it('caps description at 400 chars', () => {
    expect(() =>
      CategoryCreate.parse({ name: 'X', slug: 'ok', description: 'x'.repeat(401) }),
    ).toThrow();
  });

  it('caps icon at 40 chars', () => {
    expect(() => CategoryCreate.parse({ name: 'X', slug: 'ok', icon: 'x'.repeat(41) })).toThrow();
  });
});

describe('api/routes/admin.services — CategoryUpdate (partial)', () => {
  it('accepts an empty object (no fields to update at the schema layer)', () => {
    expect(() => CategoryUpdate.parse({})).not.toThrow();
  });

  it('accepts single-field updates', () => {
    expect(CategoryUpdate.parse({ name: 'New' }).name).toBe('New');
    expect(CategoryUpdate.parse({ isActive: false }).isActive).toBe(false);
  });

  it('still rejects invalid slug on update', () => {
    expect(() => CategoryUpdate.parse({ slug: 'BAD' })).toThrow();
  });
});

describe('api/routes/admin.services — CategoryReorder', () => {
  it('requires at least one id', () => {
    expect(() => CategoryReorder.parse({ orderedIds: [] })).toThrow();
  });

  it('accepts a list of strings', () => {
    expect(CategoryReorder.parse({ orderedIds: ['a', 'b', 'c'] }).orderedIds).toHaveLength(3);
  });

  it('rejects non-string ids', () => {
    expect(() => CategoryReorder.parse({ orderedIds: [1, 2] })).toThrow();
  });
});

describe('api/routes/admin.services — ServiceCreate', () => {
  it('requires categoryId, name; allows null prices/duration', () => {
    const r = ServiceCreate.parse({ categoryId: 'c1', name: 'Стрижка' });
    expect(r.priceFrom).toBeUndefined();
    expect(r.priceTo).toBeUndefined();
    expect(r.durationMinutes).toBeUndefined();
    expect(r.isActive).toBe(true);
    expect(r.isPopular).toBe(false);
  });

  it('rejects negative prices', () => {
    expect(() => ServiceCreate.parse({ categoryId: 'c1', name: 'N', priceFrom: -1 })).toThrow();
    expect(() => ServiceCreate.parse({ categoryId: 'c1', name: 'N', priceTo: -1 })).toThrow();
  });

  it('accepts explicit null prices', () => {
    const r = ServiceCreate.parse({ categoryId: 'c1', name: 'N', priceFrom: null });
    expect(r.priceFrom).toBeNull();
  });

  it('accepts 0 as a price', () => {
    const r = ServiceCreate.parse({ categoryId: 'c1', name: 'N', priceFrom: 0 });
    expect(r.priceFrom).toBe(0);
  });

  it('caps name at 160 and description at 800', () => {
    expect(() => ServiceCreate.parse({ categoryId: 'c1', name: 'x'.repeat(161) })).toThrow();
    expect(() =>
      ServiceCreate.parse({ categoryId: 'c1', name: 'N', description: 'x'.repeat(801) }),
    ).toThrow();
  });

  it('caps externalId at 120', () => {
    expect(() =>
      ServiceCreate.parse({
        categoryId: 'c1',
        name: 'N',
        externalId: 'x'.repeat(121),
      }),
    ).toThrow();
  });
});

describe('api/routes/admin.services — ServiceUpdate', () => {
  it('strips categoryId (the field is omitted; zod default mode is silent strip)', () => {
    // `omit({ categoryId: true })` on a partial — the field is gone.
    const r = ServiceUpdate.parse({ categoryId: 'new' });
    expect(r).not.toHaveProperty('categoryId');
  });

  it('accepts empty partial', () => {
    expect(() => ServiceUpdate.parse({})).not.toThrow();
  });

  it('accepts single-field updates (e.g. isPopular flip)', () => {
    expect(ServiceUpdate.parse({ isPopular: true }).isPopular).toBe(true);
  });
});

describe('api/routes/admin.services — ServiceReorder', () => {
  it('requires categoryId and at least one id', () => {
    expect(() => ServiceReorder.parse({ categoryId: '' })).toThrow();
    expect(() => ServiceReorder.parse({ categoryId: 'c', orderedIds: [] })).toThrow();
  });

  it('accepts a categoryId + ids list', () => {
    const r = ServiceReorder.parse({ categoryId: 'c', orderedIds: ['a', 'b'] });
    expect(r.categoryId).toBe('c');
    expect(r.orderedIds).toHaveLength(2);
  });
});
