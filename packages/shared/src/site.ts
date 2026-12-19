import { z } from 'zod';
import { SocialProfiles } from './socials.js';
import {
  DEFAULT_ADDRESS,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_DIKIDI_URL,
  DEFAULT_EMAIL,
  DEFAULT_PHONES,
  DEFAULT_SEO_TITLE,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_ACCENT_COLOR,
} from './constants.js';
import { WorkingHours, DEFAULT_WORKING_HOURS } from './working-hours.js';

// Re-export the working-hours types/helpers for any caller that pulls
// the full type set from this module alone (e.g. the site test
// importing DEFAULT_SITE_SETTINGS + DEFAULT_WORKING_HOURS together).
export { WorkingHours, DEFAULT_WORKING_HOURS } from './working-hours.js';

// ─────────────────────────────────────────────────────────────
// Site settings — five grouped DTOs edited from admin.
// Validated at the API boundary; types re-exported for web forms.
// ─────────────────────────────────────────────────────────────

/** Address + phones + email + free-form working-hours text + socials. */
export const ContactDto = z.object({
  address: z.string().trim().min(1).max(300).optional(),
  phones: z
    .array(
      z
        .string()
        .trim()
        .max(40)
        .regex(/^\+?[\d ()-]*\d[\d ()-]*$/),
    )
    .max(10)
    .optional(),
  /**
   * One of `phones` is shown as the booking phone in the bottom CTA
   * of the public Services module ("Не нашли подходящую услугу?").
   * Empty string means: fall back to the first non-empty phone. The
   * value must match an entry in `phones` exactly (we don't normalise
   * — the admin already formats each phone the way it should display).
   */
  servicesPhone: z.string().max(40).optional(),
  email: z.string().trim().email().max(160).or(z.literal('')).optional(),
  /**
   * Structured working-hours schedule. Discriminated union (see
   * `working-hours.ts`):
   *   - `daily` mode: one {start,end} pair for every day.
   *   - `weekly` mode: 7 per-day entries with optional isClosed flag.
   * The admin form edits this directly; the renderer formats it to
   * a short Russian string for the public site.
   */
  workingHours: WorkingHours.optional(),
  socials: SocialProfiles.optional(),
});
export type ContactDto = z.infer<typeof ContactDto>;

/** Map / location configuration. */
export const MapDto = z.object({
  /** yandex (auto iframe by address) | custom (use iframeUrl) | hidden. */
  provider: z.enum(['yandex', 'custom', 'hidden']).optional(),
  /** Required when provider = "custom", ignored otherwise. */
  iframeUrl: z.string().max(2000).optional(),
  /** Yandex iframe zoom 1..21. */
  zoom: z.number().int().min(1).max(21).optional(),
  /** When true, no map is rendered on the public page. */
  hidden: z.boolean().optional(),
});
export type MapDto = z.infer<typeof MapDto>;

// Absolute reference for the house, with metre offsets for the entrance.
// Legacy maps of the original address use the local vector extract.
export const MapOrigin = z
  .object({
    lat: z.number().min(-85).max(85),
    lon: z.number().min(-180).max(180),
  })
  .strict();
export type MapOrigin = z.infer<typeof MapOrigin>;
export const SitesContactDto = ContactDto.extend({ mapOrigin: MapOrigin.optional() });
export const DistrictPin = z.object({
  x: z.number().int().min(-650).max(650),
  y: z.number().int().min(-540).max(540),
});
export const DistrictMap = DistrictPin.extend({
  origin: MapOrigin.optional(),
  level: z.number().int().min(0).max(4),
  marker: z.enum(['logo', 'scissors', 'pin', 'image']),
  imageUrl: z
    .string()
    .max(255)
    .regex(/^\/media\/[\w-]+\.(?:jpe?g|png|webp|svg)$/i)
    .or(z.literal('')),
  note: z.string().trim().max(100),
  address: z.string().trim().min(1).max(300),
}).strict();
export type DistrictMap = z.infer<typeof DistrictMap>;
export const SitesMapDto = MapDto.extend({
  provider: z.enum(['yandex', 'custom', 'hidden', 'salon']).optional(),
  district: DistrictMap.optional(),
});

/** The module controls the page and menu together. Its home block has a separate preference. */
export const VisibilityDto = z.object({
  servicesPageEnabled: z.boolean().optional(),
  homeServicesSectionEnabled: z.boolean().optional(),
});
export type VisibilityDto = z.infer<typeof VisibilityDto>;

/**
 * Services-section heading copy for the landing page preview.
 *
 * The block lives on the public home page (between the advantages
 * and the stats / CTA strip) and shows a short list of categories
 * pulled from the live /api/services response. The operator can
 * edit the heading trio from the admin "Услуги и цены" page.
 */
export const ServicesSectionDto = z.object({
  subtitle: z.string().max(200).optional(),
  title: z.string().max(200).optional(),
  description: z.string().max(800).optional(),
});
export type ServicesSectionDto = z.infer<typeof ServicesSectionDto>;

/** Brand identity + SEO defaults + accent colour. */
export const BrandDto = z.object({
  brandName: z.string().trim().min(1).max(120).optional(),
  brandTagline: z.string().max(300).optional(),
  seoTitle: z.string().max(300).optional(),
  seoDescription: z.string().max(1000).optional(),
  accentColor: z
    .string()
    .regex(/^#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/)
    .optional(),
  logoUrl: z.string().max(500).optional(),
  faviconUrl: z.string().max(500).optional(),
});
export type BrandDto = z.infer<typeof BrandDto>;

/** Centralised "Записаться онлайн" CTA. */
export const CtaDto = z.object({
  ctaLabel: z.string().trim().max(60).optional(),
  ctaUrl: z.string().trim().max(500).optional(),
  /** Show the CTA button in the site header (top). */
  ctaShowInToolbar: z.boolean().optional(),
  /** Show the CTA button in the home-page hero banner. */
  ctaShowInHero: z.boolean().optional(),
  /** Show the CTA button in the home-page "Готовы записаться" block. */
  ctaShowInCtaStripBlock: z.boolean().optional(),
  /** Show the CTA button in the site footer. */
  ctaShowInFooter: z.boolean().optional(),
});
export type CtaDto = z.infer<typeof CtaDto>;

// ─────────────────────────────────────────────────────────────
// Defaults (single source for re-seeding the singleton row and
// for the web store's initial state before /api/settings resolves).
// ─────────────────────────────────────────────────────────────

export const DEFAULT_SITE_SETTINGS = {
  brandName: DEFAULT_BRAND_NAME,
  brandTagline: DEFAULT_BRAND_TAGLINE,
  address: DEFAULT_ADDRESS,
  phones: [...DEFAULT_PHONES],
  email: DEFAULT_EMAIL,
  workingHours: DEFAULT_WORKING_HOURS,
  seoTitle: DEFAULT_SEO_TITLE,
  seoDescription: DEFAULT_SEO_DESCRIPTION,
  accentColor: DEFAULT_ACCENT_COLOR,
  mapProvider: 'yandex',
  mapIframeUrl: '',
  mapZoom: 15,
  mapHidden: false,
  ctaLabel: DEFAULT_BOOKING_LABEL,
  ctaUrl: DEFAULT_DIKIDI_URL,
  ctaShowInToolbar: true,
  ctaShowInHero: true,
  ctaShowInCtaStripBlock: true,
  ctaShowInFooter: true,
  servicesPageEnabled: true,
  homeServicesSectionEnabled: true,
  servicesSection: {
    subtitle: '',
    title: 'Услуги и цены',
    description: '',
  },
} as const;
