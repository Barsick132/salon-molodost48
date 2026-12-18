import { describe, expect, it, vi } from 'vitest';
import { handleApi, type Env } from '../../../sites/app';
import { defaultCategories, servicesRoute, type Category } from '../../../sites/services';

function routes(categories: Category[] = []) {
  return (path: string, method = 'GET', body?: unknown, enabled = true) =>
    servicesRoute(categories, new URL(path, 'https://example.org'), method, body, enabled);
}

const admin = '/api/admin/services';
const cats = admin + '/categories';
const catalogue = '/api/services';

describe('Sites catalogue', () => {
  it('requires the editor revision on writes, including the first edit of a seeded catalogue', async () => {
    const origin = 'https://salon.example';
    const headers = {
      'oai-authenticated-user-id': 'owner',
      'oai-authenticated-user-email': 'owner@example.org',
    };
    const run = vi.fn(async () => ({ meta: { changes: 1 } }));
    const log = vi.fn(async () => ({ meta: { changes: 1 } }));
    const env: Env = {
      ADMIN_EMAIL: headers['oai-authenticated-user-email'],
      DB: {
        batch: vi.fn(),
        prepare: (sql) => ({
          bind() {
            return this;
          },
          async first() {
            return null;
          },
          all: vi.fn(),
          run: sql.includes('INSERT INTO team_audit') ? log : run,
        }),
      },
      BUCKET: { put: vi.fn(), get: vi.fn(), delete: vi.fn() },
    };
    const result = await handleApi(new Request(origin + admin, { headers }), env);
    expect(await result.json()).toMatchObject({ revision: 0 });
    const remove = (revision?: string) => {
      const request = new Request(origin + cats + '/' + defaultCategories()[0]!.id, {
        method: 'DELETE',
        headers,
      });
      request.headers.set('origin', origin);
      if (revision !== undefined) request.headers.set('If-Match', revision);
      return handleApi(request, env);
    };
    expect((await remove()).status).toBe(428);
    expect((await remove('1')).status).toBe(409);
    expect(run).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(await (await remove('0')).json()).toMatchObject({ revision: 1, deletedServices: 30 });
    expect(run).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledTimes(1);
  });

  it('reads all counts and rows from one snapshot without changing the public shape', () => {
    const data = defaultCategories();
    const call = routes(data);
    data[0]!.services[0]!.isActive = false;
    const result = call(admin + '?includeInactive=true&includeCategories=true') as {
      categories: { id: string; serviceCount: number }[];
      services: { categoryId: string }[];
    };
    expect(result.services).toHaveLength(66);
    for (const category of result.categories) {
      expect(category.serviceCount).toBe(
        result.services.filter((row) => row.categoryId === category.id).length,
      );
      expect(category).not.toHaveProperty('services');
    }
    expect(call(catalogue + '?includeCategories=true')).not.toHaveProperty('services');
  });
  it('uses stable IDs and independent copies of the original salon price list', () => {
    const data = defaultCategories();
    expect(data).toEqual(defaultCategories());
    expect(data).toHaveLength(4);
    const items = data.flatMap((c) => c.services);
    expect(new Set(items.map((s) => s.id)).size).toBe(66);
    expect(items[0]).toMatchObject({
      name: 'Стрижка',
      priceFrom: 2000,
      priceTo: 2000,
      durationMinutes: 60,
    });
    data[0]!.services.length = 0;
    expect(defaultCategories()[0]!.services).toHaveLength(30);
  });

  it('enforces the visibility gate and excludes inactive data and admin fields', () => {
    const data = defaultCategories();
    const call = routes(data);
    const category = data[0]!;
    const [hidden, visible] = category.services;
    call(admin + '/' + hidden!.id, 'PATCH', { isActive: false });
    call(admin + '/' + visible!.id, 'PATCH', { externalId: 'internal' });
    const path = catalogue + '/' + category.slug;
    const result = call(path) as { category: Category };
    expect(result.category.services[0]?.id).toBe(visible!.id);
    expect(result.category.services[0]).not.toHaveProperty('externalId');
    expect(result.category.services[0]).not.toHaveProperty('updatedAt');
    expect(() => call(catalogue, 'GET', undefined, false)).toThrow('Модуль услуг отключён');
    expect(() => call(path, 'GET', undefined, false)).toThrow('Модуль услуг отключён');
    call(cats + '/' + category.id, 'PATCH', { isActive: false });
    expect(() => call(path)).toThrow('Категория не найдена');
    expect(call(catalogue)).toEqual({ categories: data.slice(1) });
    expect(call(cats, 'GET', undefined, false)).toMatchObject({
      categories: [{ serviceCount: 30, isActive: false }, {}, {}, {}],
    });
  });

  it('creates, edits, filters, moves and deletes services from the admin forms', () => {
    const data: Category[] = [];
    const call = routes(data);
    call(cats, 'POST', { name: 'Маникюр', slug: 'nails' });
    call(cats, 'POST', { name: 'Дизайн', slug: 'design' });
    const [first, second] = data;
    const categoryId = first!.id;
    const created = call(admin, 'POST', { categoryId, name: 'Покрытие', priceFrom: 0 }) as {
      service: { id: string };
    };
    const path = admin + '/' + created.service.id;
    call(path, 'PATCH', { isActive: false });
    expect(call(admin)).toEqual({ services: [] });
    expect(call(admin + '?includeInactive=true&categoryId=' + categoryId)).toMatchObject({
      services: [{ category: { id: categoryId, slug: 'nails' }, priceFrom: 0, priceTo: null }],
    });
    call(path, 'PATCH', { categoryId: second!.id, isActive: true, priceFrom: null });
    expect(first!.services).toEqual([]);
    expect(second!.services).toMatchObject([{ name: 'Покрытие', categoryId: second!.id }]);
    expect(call(path, 'DELETE')).toEqual({ ok: true });
    expect(second!.services).toEqual([]);
    call(admin, 'POST', { categoryId, name: 'Маникюр' });
    expect(call(cats + '/' + categoryId, 'DELETE')).toEqual({ ok: true, deletedServices: 1 });
    expect(call(admin)).toEqual({ services: [] });
  });

  it('rejects invalid inputs and conflicts before mutating the catalogue', () => {
    const data = defaultCategories();
    const call = routes(data);
    const category = data[0]!;
    const service = category.services[0]!;
    expect(() => call(cats, 'POST', { name: 'x', slug: 'bad slug' })).toThrow();
    expect(() => call(cats, 'POST', { name: 'x', slug: category.slug })).toThrow('Slug');
    expect(() => call(cats + '/' + category.id, 'PATCH', { slug: data[1]!.slug })).toThrow('Slug');
    const path = admin + '/' + service.id;
    expect(() => call(path, 'PATCH', { priceFrom: -10 })).toThrow();
    expect(() => call(path, 'PATCH', { priceTo: 150 })).toThrow('Цена');
    expect(() => call(path, 'PATCH', { name: '  ' })).toThrow();
    expect(() => call(cats + '/' + category.id, 'PATCH', { imageUrl: 'javascript:x' })).toThrow();
    expect(() =>
      call(cats, 'POST', { name: 'A', slug: 'a', imageUrl: '//bad.test/x.png' }),
    ).toThrow();
    expect(() => call(path, 'PATCH', { categoryId: 'missing' })).toThrow('Категория');
    expect(() => call(admin, 'POST', { categoryId: 'missing', name: 'x' })).toThrow('Категория');
    expect(() => call(admin + '/missing', 'DELETE')).toThrow('Услуга');
    expect(data).toEqual(defaultCategories());
  });

  it('publishes editable category photos and hides categories without visible services', () => {
    const data = defaultCategories();
    const call = routes(data);
    expect(data.map((item) => item.imageUrl)).toEqual(
      ['women', 'men', 'nails', 'eyes'].map((name) => '/images/' + name + '.webp'),
    );
    call(cats, 'POST', { name: 'Новая', slug: 'new', imageUrl: '/images/eyes.webp' });
    const category = data[4]!;
    expect((call(catalogue) as { categories: Category[] }).categories).toHaveLength(4);
    call(admin, 'POST', { name: 'Первая', categoryId: category.id });
    call(admin, 'POST', { name: 'Вторая', categoryId: category.id });
    const imageUrl = '/media/810d91c1-a37d-4e30-a295-67c9d11b5afc.jpg';
    call(cats + '/' + category.id, 'PATCH', { slug: 'salon', icon: 'A', imageUrl });
    const result = () => (call(catalogue + '/salon') as { category: Category }).category;
    expect(result()).toMatchObject({ imageUrl, icon: 'A', services: [{ order: 0 }, { order: 1 }] });
    call(cats + '/' + category.id, 'PATCH', { imageUrl: '' });
    expect(result().imageUrl).toBe('');
    for (const item of category.services) call(admin + '/' + item.id, 'PATCH', { isActive: false });
    expect(result).toThrow('Категория не найдена');
  });

  it('reorders categories and services without moving unrelated or hidden items', () => {
    const data = defaultCategories();
    const call = routes(data);
    const category = data[0]!;
    const ids = data.map((c) => c.id).reverse();
    call(cats + '/reorder', 'POST', { orderedIds: ids });
    expect((call(catalogue) as { categories: Category[] }).categories.map((c) => c.id)).toEqual(
      ids,
    );
    const [a, b, c] = category.services;
    const reorder = (orderedIds: string[]) =>
      call(admin + '/reorder', 'POST', { categoryId: category.id, orderedIds });
    expect(() => reorder([a!.id, data[1]!.services[0]!.id])).toThrow('список');
    expect(() => reorder([a!.id, a!.id])).toThrow('список');
    call(admin + '/' + b!.id, 'PATCH', { isActive: false });
    reorder([c!.id, a!.id]);
    const list = call(admin + '?includeInactive=true&categoryId=' + category.id) as {
      services: { id: string }[];
    };
    expect(list.services.slice(0, 3).map((s) => s.id)).toEqual([c!.id, b!.id, a!.id]);
  });
});
