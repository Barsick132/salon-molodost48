import { describe, expect, it } from 'vitest';
import { Service, ServiceCategory, YandexServiceRow } from '../service.js';

describe('shared/service — ServiceCategory', () => {
  it('fills defaults for icon/description/isActive', () => {
    const r = ServiceCategory.parse({
      id: 'cuid',
      name: 'Парикмахерский зал',
      slug: 'hair',
      order: 0,
    });
    expect(r.icon).toBe('');
    expect(r.description).toBe('');
    expect(r.isActive).toBe(true);
  });

  it('accepts the full payload', () => {
    const r = ServiceCategory.parse({
      id: '1',
      name: 'A',
      slug: 'a',
      icon: 'tag',
      description: 'desc',
      order: 5,
      isActive: false,
    });
    expect(r.order).toBe(5);
    expect(r.isActive).toBe(false);
  });

  it('rejects empty name or slug', () => {
    expect(() => ServiceCategory.parse({ id: '1', name: '', slug: 'a', order: 0 })).toThrow();
    expect(() => ServiceCategory.parse({ id: '1', name: 'A', slug: '', order: 0 })).toThrow();
  });

  it('caps name at 80 and slug at 80 chars', () => {
    expect(() =>
      ServiceCategory.parse({ id: '1', name: 'x'.repeat(81), slug: 'a', order: 0 }),
    ).toThrow();
    expect(() =>
      ServiceCategory.parse({ id: '1', name: 'A', slug: 'x'.repeat(81), order: 0 }),
    ).toThrow();
  });

  it('caps icon at 40 and description at 400 chars', () => {
    expect(() =>
      ServiceCategory.parse({ id: '1', name: 'A', slug: 'a', icon: 'x'.repeat(41), order: 0 }),
    ).toThrow();
    expect(() =>
      ServiceCategory.parse({
        id: '1',
        name: 'A',
        slug: 'a',
        description: 'x'.repeat(401),
        order: 0,
      }),
    ).toThrow();
  });

  it('rejects negative order', () => {
    expect(() => ServiceCategory.parse({ id: '1', name: 'A', slug: 'a', order: -1 })).toThrow();
  });
});

describe('shared/service — Service', () => {
  it('fills defaults for optional fields', () => {
    const r = Service.parse({
      id: '1',
      categoryId: 'cat-1',
      name: 'Маникюр',
      order: 0,
    });
    expect(r.description).toBe('');
    expect(r.priceFrom).toBeNull();
    expect(r.priceTo).toBeNull();
    expect(r.durationMinutes).toBeNull();
    expect(r.isPopular).toBe(false);
    expect(r.isActive).toBe(true);
  });

  it('accepts all fields populated', () => {
    const r = Service.parse({
      id: '1',
      categoryId: 'c',
      name: 'N',
      description: 'D',
      priceFrom: 1000,
      priceTo: 2000,
      durationMinutes: 60,
      isPopular: true,
      isActive: false,
      order: 1,
    });
    expect(r.priceFrom).toBe(1000);
    expect(r.priceTo).toBe(2000);
  });

  it('rejects empty name', () => {
    expect(() => Service.parse({ id: '1', categoryId: 'c', name: '', order: 0 })).toThrow();
  });

  it('caps name at 160 chars and description at 800', () => {
    expect(() =>
      Service.parse({ id: '1', categoryId: 'c', name: 'x'.repeat(161), order: 0 }),
    ).toThrow();
    expect(() =>
      Service.parse({
        id: '1',
        categoryId: 'c',
        name: 'N',
        description: 'x'.repeat(801),
        order: 0,
      }),
    ).toThrow();
  });

  it('rejects negative prices/duration', () => {
    expect(() =>
      Service.parse({ id: '1', categoryId: 'c', name: 'N', priceFrom: -1, order: 0 }),
    ).toThrow();
    expect(() =>
      Service.parse({ id: '1', categoryId: 'c', name: 'N', durationMinutes: -1, order: 0 }),
    ).toThrow();
  });

  it('requires categoryId', () => {
    expect(() => Service.parse({ id: '1', name: 'N', order: 0 })).toThrow();
  });
});

describe('shared/service — YandexServiceRow', () => {
  it('accepts empty category/name strings (the importer does its own validation)', () => {
    // YandexServiceRow is the raw export shape — the importer normalises
    // and validates; the schema only enforces types. Empty strings pass.
    expect(YandexServiceRow.parse({ category: '', name: 'N' }).category).toBe('');
    expect(YandexServiceRow.parse({ category: 'C', name: '' }).name).toBe('');
  });

  it('fills empty defaults for description and absent price/duration', () => {
    const r = YandexServiceRow.parse({ category: 'C', name: 'N' });
    expect(r.description).toBe('');
    expect(r.priceFrom).toBeUndefined();
    expect(r.externalId).toBeUndefined();
  });

  it('accepts an optional externalId and null prices', () => {
    const r = YandexServiceRow.parse({
      externalId: 'ext-1',
      category: 'C',
      name: 'N',
      priceFrom: null,
      priceTo: null,
      durationMinutes: null,
    });
    expect(r.externalId).toBe('ext-1');
    expect(r.priceFrom).toBeNull();
  });

  it('rejects negative prices', () => {
    expect(() => YandexServiceRow.parse({ category: 'C', name: 'N', priceFrom: -1 })).toThrow();
  });
});
