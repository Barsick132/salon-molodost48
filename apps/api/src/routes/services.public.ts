/**
 * Public services endpoints — used by the public site's /services page.
 *
 * GET /api/services                — list all active categories with active services
 * GET /api/services/:categorySlug  — single category with services
 *
 * No auth required. Response shape mirrors @molodost/shared ServiceCategory + Service.
 *
 * Module gate:
 *   Both routes honour `SiteSettings.servicesEnabled`. When the flag is
 *   false, every public call returns 404 with the same shape the
 *   frontend already handles — so /services renders the same
 *   "Страница недоступна" as a missing page. The admin panel uses
 *   /api/admin/services which has no such gate (admin must always be
 *   able to manage categories).
 */

import type { FastifyInstance } from 'fastify';

/**
 * Read the servicesEnabled flag. Exported so we can stub it from
 * integration tests without dragging the whole SiteSettings row in.
 */
export async function isServicesModuleEnabled(app: FastifyInstance): Promise<boolean> {
  const row = await app.prisma.siteSettings.findUnique({ where: { id: 'singleton' } });
  // When the row is missing (fresh DB before any upsert) we treat the
  // module as enabled — the upsert in routes/settings.public.ts will
  // create the row on the next /api/settings call.
  return row ? row.servicesPageEnabled : true;
}

export default async function publicServicesRoutes(app: FastifyInstance) {
  // GET /api/services
  app.get('/services', async (_req, reply) => {
    if (!(await isServicesModuleEnabled(app))) {
      reply
        .code(404)
        .send({ error: { code: 'module_disabled', message: 'Модуль услуг отключён' } });
      return;
    }
    const categories = await app.prisma.serviceCategory.findMany({
      where: { isActive: true },
      orderBy: { order: 'asc' },
      include: {
        services: {
          where: { isActive: true },
          orderBy: { order: 'asc' },
        },
      },
    });
    return {
      categories: categories.map((c) => ({
        id: c.id,
        name: c.name,
        slug: c.slug,
        icon: c.icon,
        description: c.description,
        order: c.order,
        isActive: c.isActive,
        services: c.services.map((s) => ({
          id: s.id,
          categoryId: s.categoryId,
          name: s.name,
          description: s.description,
          priceFrom: s.priceFrom,
          priceTo: s.priceTo,
          durationMinutes: s.durationMinutes,
          isPopular: s.isPopular,
          isActive: s.isActive,
          order: s.order,
        })),
      })),
    };
  });

  // GET /api/services/:categorySlug
  app.get<{ Params: { categorySlug: string } }>('/services/:categorySlug', async (req, reply) => {
    if (!(await isServicesModuleEnabled(app))) {
      reply
        .code(404)
        .send({ error: { code: 'module_disabled', message: 'Модуль услуг отключён' } });
      return;
    }
    const category = await app.prisma.serviceCategory.findUnique({
      where: { slug: req.params.categorySlug },
      include: {
        services: {
          where: { isActive: true },
          orderBy: { order: 'asc' },
        },
      },
    });
    if (!category || !category.isActive) {
      reply.code(404).send({ error: { code: 'not_found', message: 'Category not found' } });
      return;
    }
    return {
      category: {
        id: category.id,
        name: category.name,
        slug: category.slug,
        icon: category.icon,
        description: category.description,
        order: category.order,
        isActive: category.isActive,
        services: category.services.map((s) => ({
          id: s.id,
          categoryId: s.categoryId,
          name: s.name,
          description: s.description,
          priceFrom: s.priceFrom,
          priceTo: s.priceTo,
          durationMinutes: s.durationMinutes,
          isPopular: s.isPopular,
          isActive: s.isActive,
          order: s.order,
        })),
      },
    };
  });
}
