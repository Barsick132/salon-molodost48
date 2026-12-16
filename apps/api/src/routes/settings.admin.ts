/**
 * Admin site settings — full row edit.
 *
 *   GET   /api/admin/site                       — all fields
 *   PUT   /api/admin/site/contact                — phones, address, workingHoursText, socials, email
 *   PUT   /api/admin/site/map                    — provider, iframeUrl, zoom, hidden
 *   PUT   /api/admin/site/visibility             — servicesPageEnabled, homeServicesSectionEnabled
 *   PUT   /api/admin/site/brand                  — name, tagline, seo, accent
 *   PUT   /api/admin/site/cta                    — booking button label, url, showIn* flags
 *
 * Every mutation logs an AuditLog entry.
 */

import type { FastifyInstance, FastifyPluginAsync, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  BrandDto,
  ContactDto,
  CtaDto,
  MapDto,
  VisibilityDto,
  ServicesSectionDto,
} from '@molodost/shared';

function js(s: z.ZodType): unknown {
  return zodToJsonSchema(s, { target: 'jsonSchema7' });
}

// Re-export DTO schemas from shared for use inside this module.
const Contact = ContactDto;
// Local alias for the Map DTO. (Inherting a name from a built-in like
// `Map` would shadow it; the trailing underscore exists purely to
// avoid that. We don't re-export it.)
const MapSchema = MapDto;
const Visibility = VisibilityDto;
const ServicesSection = ServicesSectionDto;
const Brand = BrandDto;
const Cta = CtaDto;

async function getOrCreate(app: FastifyInstance) {
  return app.prisma.siteSettings.upsert({
    where: { id: 'singleton' },
    create: { id: 'singleton' },
    update: {},
  });
}

async function audit(app: FastifyInstance, req: FastifyRequest, action: string, diff: unknown) {
  await app.prisma.auditLog.create({
    data: {
      userId: req.adminUser!.id,
      action,
      entity: 'SiteSettings',
      entityId: 'singleton',
      diff: (diff ?? {}) as object,
      ipAddress: req.ip,
      userAgent: req.headers['user-agent'] ?? '',
    },
  });
}

const plugin: FastifyPluginAsync = async (app) => {
  app.addHook('preHandler', app.auth.requireAdmin);

  // GET full row
  app.get('/site', async () => {
    const row = await getOrCreate(app);
    return { ...row, servicesInNavEnabled: row.servicesPageEnabled };
  });

  // PUT contact
  app.put(
    '/site/contact',
    {
      schema: { body: js(Contact) },
    },
    async (req) => {
      const patch = req.body as z.infer<typeof Contact>;
      const updated = await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: {
          ...(patch.address !== undefined ? { address: patch.address } : {}),
          ...(patch.phones !== undefined ? { phones: patch.phones } : {}),
          ...(patch.servicesPhone !== undefined ? { servicesPhone: patch.servicesPhone } : {}),
          ...(patch.email !== undefined ? { email: patch.email } : {}),
          ...(patch.workingHours !== undefined
            ? { workingHours: patch.workingHours as object }
            : {}),
          ...(patch.socials !== undefined ? { socials: patch.socials } : {}),
        },
      });
      await audit(app, req, 'site.contact.update', patch);
      return {
        ok: true,
        contact: {
          address: updated.address,
          phones: updated.phones,
          servicesPhone: updated.servicesPhone,
          email: updated.email,
          workingHours: updated.workingHours,
          socials: updated.socials,
        },
      };
    },
  );

  // PUT map
  app.put(
    '/site/map',
    {
      schema: { body: js(MapSchema) },
    },
    async (req) => {
      const patch = req.body as z.infer<typeof MapSchema>;
      const updated = await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: {
          ...(patch.provider !== undefined ? { mapProvider: patch.provider } : {}),
          ...(patch.iframeUrl !== undefined ? { mapIframeUrl: patch.iframeUrl } : {}),
          ...(patch.zoom !== undefined ? { mapZoom: patch.zoom } : {}),
          ...(patch.hidden !== undefined ? { mapHidden: patch.hidden } : {}),
        },
      });
      await audit(app, req, 'site.map.update', patch);
      return {
        ok: true,
        map: {
          provider: updated.mapProvider,
          iframeUrl: updated.mapIframeUrl,
          zoom: updated.mapZoom,
          hidden: updated.mapHidden,
        },
      };
    },
  );

  // PUT visibility
  app.put(
    '/site/visibility',
    {
      schema: { body: js(Visibility) },
    },
    async (req) => {
      const patch = Visibility.parse(req.body);
      await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: { ...patch },
      });
      await audit(app, req, 'site.visibility.update', patch);
      return { ok: true };
    },
  );

  // PUT brand
  app.put(
    '/site/brand',
    {
      schema: { body: js(Brand) },
    },
    async (req) => {
      const patch = req.body as z.infer<typeof Brand>;
      await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: { ...patch },
      });
      await audit(app, req, 'site.brand.update', patch);
      return { ok: true };
    },
  );

  // PUT services-section (heading copy for the landing-page preview)
  app.put(
    '/site/services-section',
    {
      schema: { body: js(ServicesSection) },
    },
    async (req) => {
      const patch = req.body as z.infer<typeof ServicesSection>;
      const updated = await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: {
          ...(patch.subtitle !== undefined ? { servicesSectionSubtitle: patch.subtitle } : {}),
          ...(patch.title !== undefined ? { servicesSectionTitle: patch.title } : {}),
          ...(patch.description !== undefined
            ? { servicesSectionDescription: patch.description }
            : {}),
        },
      });
      await audit(app, req, 'site.servicesSection.update', patch);
      return {
        ok: true,
        servicesSection: {
          subtitle: updated.servicesSectionSubtitle,
          title: updated.servicesSectionTitle,
          description: updated.servicesSectionDescription,
        },
      };
    },
  );

  // PUT cta
  app.put(
    '/site/cta',
    {
      schema: { body: js(Cta) },
    },
    async (req) => {
      const patch = req.body as z.infer<typeof Cta>;
      await app.prisma.siteSettings.update({
        where: { id: 'singleton' },
        data: { ...patch },
      });
      await audit(app, req, 'site.cta.update', patch);
      return { ok: true };
    },
  );
};

export default plugin;
