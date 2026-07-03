import { describe, expect, it } from 'vitest';
import servicesPublicRoute from '../../routes/services.public.js';
import { buildTestApp } from '../helpers/mini-app.js';

function catRow(
  id: string,
  name: string,
  slug: string,
  services: Array<Record<string, unknown>> = [],
  isActive = true,
) {
  return { id, name, slug, icon: '', description: '', order: 0, isActive, services };
}

function fakeServiceStore(categories: Array<ReturnType<typeof catRow>>) {
  return {
    // Module gate lives on SiteSettings — default to enabled here so
    // the existing assertions keep working. The dedicated gate suite
    // (services.public.gate.test.ts) flips this off.
    siteSettings: {
      findUnique: async () => ({ servicesPageEnabled: true }),
    },
    serviceCategory: {
      findMany: async (args: {
        where?: { isActive?: boolean };
        include?: { services: unknown };
        orderBy?: unknown;
      }) => {
        const wantActive = args.where?.isActive;
        const filtered =
          wantActive === undefined
            ? categories
            : categories.filter((c) => c.isActive === wantActive);
        return filtered;
      },
      findUnique: async (args: { where: { slug: string } }) => {
        return categories.find((c) => c.slug === args.where.slug) ?? null;
      },
    },
  };
}

describe('GET /api/services — public route (integration)', () => {
  it('lists active categories with their active services in order', async () => {
    const cats = [
      catRow('c1', 'Стрижки', 'strizhki', [
        {
          id: 's1',
          name: 'Стрижка женская',
          priceFrom: 1500,
          order: 0,
          isActive: true,
          categoryId: 'c1',
        },
        {
          id: 's2',
          name: 'Стрижка мужская',
          priceFrom: 1000,
          order: 1,
          isActive: true,
          categoryId: 'c1',
        },
      ]),
      catRow('c2', 'Маникюр', 'manikyur', [
        {
          id: 's3',
          name: 'Классический',
          priceFrom: 800,
          order: 0,
          isActive: true,
          categoryId: 'c2',
        },
      ]),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore(cats) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(200);
    const body = res.json();
    expect(body.categories).toHaveLength(2);
    expect(body.categories[0].slug).toBe('strizhki');
    expect(body.categories[0].services).toHaveLength(2);
    expect(body.categories[1].services).toHaveLength(1);
  });

  it('excludes inactive categories from the list', async () => {
    const cats = [catRow('c1', 'Active', 'a', [], true), catRow('c2', 'Hidden', 'h', [], false)];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore(cats) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.json().categories).toHaveLength(1);
    expect(res.json().categories[0].slug).toBe('a');
  });

  it('returns 200 with empty categories array when DB has none', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore([]) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(200);
    expect(res.json().categories).toEqual([]);
  });
});

describe('GET /api/services/:categorySlug — public route (integration)', () => {
  it('returns 200 with the category and its services by slug', async () => {
    const cats = [
      catRow('c1', 'Стрижки', 'strizhki', [
        { id: 's1', name: 'Стрижка', priceFrom: 1500, order: 0, isActive: true, categoryId: 'c1' },
      ]),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore(cats) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/strizhki' });
    expect(res.statusCode).toBe(200);
    const cat = res.json().category;
    expect(cat.slug).toBe('strizhki');
    expect(cat.services).toHaveLength(1);
  });

  it('returns 404 when the slug does not exist', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore([]) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/missing' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });

  it('returns 404 for an inactive category', async () => {
    const cats = [catRow('c1', 'Hidden', 'h', [], false)];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakeServiceStore(cats) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/h' });
    expect(res.statusCode).toBe(404);
  });
});
