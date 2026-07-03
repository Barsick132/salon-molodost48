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

/**
 * Build a fake Prisma client that:
 *   - serves SiteSettings.servicesPageEnabled (the gate)
 *   - serves the categories list when enabled
 *   - serves the by-slug lookup when enabled
 *   - never serves anything when disabled (route returns 404 before query)
 */
function fakePrisma(opts: { moduleEnabled: boolean; categories?: ReturnType<typeof catRow>[] }) {
  const settings = { servicesPageEnabled: opts.moduleEnabled };
  return {
    siteSettings: {
      findUnique: async () => settings,
    },
    serviceCategory: {
      findMany: async () => opts.categories ?? [],
      findUnique: async () => null,
    },
  };
}

describe('GET /api/services \u2014 module gate (integration)', () => {
  it('returns the list when servicesPageEnabled=true', async () => {
    const cats = [
      catRow('c1', '\u0421\u0442\u0440\u0438\u0436\u043a\u0438', 'strizhki', [
        { id: 's1', name: 'S1', priceFrom: 1500, order: 0, isActive: true, categoryId: 'c1' },
      ]),
    ];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrisma({ moduleEnabled: true, categories: cats }) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(200);
    expect(res.json().categories).toHaveLength(1);
  });

  it('returns 404 when servicesPageEnabled=false', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrisma({ moduleEnabled: false }) as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('module_disabled');
  });

  it('does NOT query serviceCategory when disabled (skips round-trip)', async () => {
    let categoryQueries = 0;
    const app = await buildTestApp((app) => {
      app.decorate('prisma', {
        siteSettings: { findUnique: async () => ({ servicesPageEnabled: false }) },
        serviceCategory: {
          findMany: async () => {
            categoryQueries++;
            return [];
          },
          findUnique: async () => {
            categoryQueries++;
            return null;
          },
        },
      } as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    await app.inject({ method: 'GET', url: '/api/services' });
    expect(categoryQueries).toBe(0);
  });

  it('treats a missing settings row as enabled (fresh DB before first /settings)', async () => {
    const cats = [catRow('c1', 'X', 'x')];
    const app = await buildTestApp((app) => {
      app.decorate('prisma', {
        siteSettings: { findUnique: async () => null },
        serviceCategory: {
          findMany: async () => cats,
          findUnique: async () => cats[0],
        },
      } as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services' });
    expect(res.statusCode).toBe(200);
    expect(res.json().categories).toHaveLength(1);
  });
});

describe('GET /api/services/:slug \u2014 module gate (integration)', () => {
  it('returns the category when servicesPageEnabled=true', async () => {
    const cat = catRow('c1', '\u0421\u0442\u0440\u0438\u0436\u043a\u0438', 'strizhki');
    const app = await buildTestApp((app) => {
      app.decorate('prisma', {
        siteSettings: { findUnique: async () => ({ servicesPageEnabled: true }) },
        serviceCategory: {
          findMany: async () => [cat],
          findUnique: async () => cat,
        },
      } as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/strizhki' });
    expect(res.statusCode).toBe(200);
    expect(res.json().category.slug).toBe('strizhki');
  });

  it('returns 404 with module_disabled when servicesPageEnabled=false', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', {
        siteSettings: { findUnique: async () => ({ servicesPageEnabled: false }) },
        serviceCategory: {
          findMany: async () => [],
          findUnique: async () => null,
        },
      } as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/strizhki' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('module_disabled');
  });

  it('still returns 404 not_found when enabled but category is missing', async () => {
    const app = await buildTestApp((app) => {
      app.decorate('prisma', {
        siteSettings: { findUnique: async () => ({ servicesPageEnabled: true }) },
        serviceCategory: {
          findMany: async () => [],
          findUnique: async () => null,
        },
      } as never);
      return app.register(servicesPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/services/missing' });
    expect(res.statusCode).toBe(404);
    expect(res.json().error.code).toBe('not_found');
  });
});
