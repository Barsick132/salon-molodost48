import { z } from 'zod';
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
  DEFAULT_WORKING_HOURS_TEXT,
} from './constants.js';

// ─────────────────────────────────────────────────────────────
// Site settings — five grouped DTOs edited from admin.
// Validated at the API boundary; types re-exported for web forms.
// ─────────────────────────────────────────────────────────────

/** Address + phones + email + free-form working-hours text + socials. */
export const ContactDto = z.object({
  address: z.string().min(1).max(300).optional(),
  phones: z.array(z.string().max(40)).max(10).optional(),
  /**
   * One of `phones` is shown as the booking phone in the bottom CTA
   * of the public Services module ("Не нашли подходящую услугу?").
   * Empty string means: fall back to the first non-empty phone. The
   * value must match an entry in `phones` exactly (we don't normalise
   * — the admin already formats each phone the way it should display).
   */
  servicesPhone: z.string().max(40).optional(),
  email: z.string().email().max(160).optional(),
  /**
   * Single-line, free-form working-hours text. Examples:
   *   "пн-пт 10:00–20:00, сб-вс выходной"
   *   "Ежедневно 10:00–20:00"
   */
  workingHoursText: z.string().max(500).optional(),
  socials: z.record(z.string(), z.string().url().or(z.literal(''))).optional(),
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

/** Page / section visibility flags. */
export const VisibilityDto = z.object({
  servicesPageEnabled: z.boolean().optional(),
  homeServicesSectionEnabled: z.boolean().optional(),
  servicesInNavEnabled: z.boolean().optional(),
});
export type VisibilityDto = z.infer<typeof VisibilityDto>;

/** Brand identity + SEO defaults + accent colour. */
export const BrandDto = z.object({
  brandName: z.string().max(120).optional(),
  brandTagline: z.string().max(300).optional(),
  seoTitle: z.string().max(300).optional(),
  seoDescription: z.string().max(1000).optional(),
  accentColor: z
    .string()
    .regex(/^#[0-9A-Fa-f]{3,8}$/)
    .optional(),
  logoUrl: z.string().max(500).optional(),
  faviconUrl: z.string().max(500).optional(),
});
export type BrandDto = z.infer<typeof BrandDto>;

/** Centralised "Записаться онлайн" CTA. */
export const CtaDto = z.object({
  ctaLabel: z.string().max(60).optional(),
  ctaUrl: z.string().max(500).optional(),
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
  workingHoursText: DEFAULT_WORKING_HOURS_TEXT,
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
  servicesInNavEnabled: true,
} as const;
