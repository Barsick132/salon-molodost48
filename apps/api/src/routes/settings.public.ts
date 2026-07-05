/**
 * Public site settings — read-only projection used by the public site.
 * Trimmed to a known-safe shape; nothing secret, no admin toggles.
 *
 * GET /api/settings → brand, contact info, map config, cta button,
 * page visibility flags, SEO meta.
 */

import type { FastifyPluginAsync } from 'fastify';
import type { SiteSettings } from '@prisma/client';

/**
 * Build the public, trimmed projection of SiteSettings returned by
 * /api/settings. Exported for unit tests.
 *
 * Shape mirrors packages/shared/src/site.ts CtaDto + contact/map/seo.
 */
export function safe(d: SiteSettings) {
  return {
    brand: {
      name: d.brandName,
      tagline: d.brandTagline,
    },
    contact: {
      address: d.address,
      phones: d.phones,
      // Picked in the admin "Контакты" form (one of `phones`); empty
      // means the services page falls back to the first phone.
      servicesPhone: d.servicesPhone,
      email: d.email,
      // Free-form working-hours text. Public site displays it as-is.
      workingHours: d.workingHoursText,
      socials: d.socials,
    },
    map: {
      // "yandex" (auto iframe by address) | "custom" (use iframeUrl) | "hidden"
      provider: d.mapProvider,
      iframeUrl: d.mapIframeUrl || null,
      zoom: d.mapZoom,
      hidden: d.mapHidden,
    },
    cta: {
      label: d.ctaLabel,
      url: d.ctaUrl,
      showInToolbar: d.ctaShowInToolbar,
      showInHero: d.ctaShowInHero,
      showInCtaStripBlock: d.ctaShowInCtaStripBlock,
      showInFooter: d.ctaShowInFooter,
    },
    pages: {
      servicesEnabled: d.servicesPageEnabled,
      homeServicesSectionEnabled: d.homeServicesSectionEnabled,
      servicesInNavEnabled: d.servicesInNavEnabled,
    },
    seo: {
      title: d.seoTitle,
      description: d.seoDescription,
    },
    accentColor: d.accentColor,
    logoUrl: d.logoUrl || null,
    faviconUrl: d.faviconUrl || null,
  };
}

const plugin: FastifyPluginAsync = async (app) => {
  app.get('/settings', async (_req, reply) => {
    const row = await app.prisma.siteSettings.upsert({
      where: { id: 'singleton' },
      create: { id: 'singleton' },
      update: {},
    });
    reply.header('Cache-Control', 'public, max-age=60, stale-while-revalidate=300');
    return safe(row);
  });
};

export default plugin;
