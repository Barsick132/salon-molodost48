/**
 * Public site settings — read-only projection used by the public site.
 * Trimmed to a known-safe shape; nothing secret, no admin toggles.
 *
 * GET /api/settings → brand, contact info, map config, cta button,
 * page visibility flags, SEO meta.
 */

import type { FastifyPluginAsync } from 'fastify';
import type { SiteSettings } from '@prisma/client';
import {
  WorkingHours,
  formatWorkingHours,
  DEFAULT_WORKING_HOURS,
  type WorkingHours as WorkingHoursType,
} from '@molodost/shared';

/**
 * Parse the JSONB column back into a typed WorkingHours. Falls back
 * to the historical "10:00-20:00 daily" default when the column is
 * missing the discriminator or fails validation — the admin form
 * will overwrite it on the next save.
 */
function safeWorkingHours(raw: unknown): WorkingHoursType {
  const r = WorkingHours.safeParse(raw);
  return r.success ? r.data : DEFAULT_WORKING_HOURS;
}

function formatWorkingHoursSafe(raw: unknown): string {
  return formatWorkingHours(safeWorkingHours(raw));
}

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
      // Structured working-hours schedule (WorkingHours in
      // @molodost/shared). The admin form edits this; the public
      // contacts page renders `workingHoursDisplay` (pre-formatted).
      workingHours: safeWorkingHours(d.workingHours),
      workingHoursDisplay: formatWorkingHoursSafe(d.workingHours),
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
    servicesSection: {
      subtitle: d.servicesSectionSubtitle,
      title: d.servicesSectionTitle,
      description: d.servicesSectionDescription,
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
