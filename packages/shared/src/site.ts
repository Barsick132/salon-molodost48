import { z } from 'zod';
import {
  DEFAULT_ADDRESS,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_EMAIL,
  DEFAULT_PHONES,
  DEFAULT_SEO_TITLE,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_WORKING_HOURS_TEXT,
} from './constants.js';

/**
 * Singleton site-wide settings — one row, edited via admin.
 */
export const SiteSettings = z.object({
  id: z.literal('singleton'),
  brandName: z.string().min(1).max(80).default(DEFAULT_BRAND_NAME),
  brandTagline: z.string().max(160).default(DEFAULT_BRAND_TAGLINE),
  logoMediaId: z.string().nullable().default(null),
  faviconMediaId: z.string().nullable().default(null),

  // Contacts
  address: z.string().max(280).default(DEFAULT_ADDRESS),
  mapEmbedUrl: z.string().max(800).default(''),
  phones: z.array(z.string().max(40)).default([...DEFAULT_PHONES]),
  email: z.string().email().max(120).default(DEFAULT_EMAIL),
  workingHours: z
    .array(
      z.object({
        day: z.string().max(20),
        from: z.string().max(10),
        to: z.string().max(10),
        closed: z.boolean().default(false),
      }),
    )
    .length(7)
    .default([
      { day: 'Пн', from: '10:00', to: '20:00', closed: false },
      { day: 'Вт', from: '10:00', to: '20:00', closed: false },
      { day: 'Ср', from: '10:00', to: '20:00', closed: false },
      { day: 'Чт', from: '10:00', to: '20:00', closed: false },
      { day: 'Пт', from: '10:00', to: '20:00', closed: false },
      { day: 'Сб', from: '10:00', to: '20:00', closed: false },
      { day: 'Вс', from: '10:00', to: '20:00', closed: false },
    ]),

  // Social
  socials: z
    .object({
      vk: z.string().max(280).default('https://vk.com/salon_molodost48'),
      telegram: z.string().max(280).default(''),
      whatsapp: z.string().max(280).default(''),
      instagram: z.string().max(280).default(''),
      youtube: z.string().max(280).default(''),
    })
    .default({}),

  // Booking integration — separate from DEFAULT_DIKIDI_URL because the
  // legacy schema uses a different target (public company page rather
  // than the modal widget). Kept as a literal here intentionally; if
  // the project consolidates onto the modal, replace with the constant.
  bookingUrl: z.string().max(500).default('https://dikidi.ru/1475188'),

  // SEO defaults
  seoTitle: z.string().max(160).default(DEFAULT_SEO_TITLE),
  seoDescription: z.string().max(400).default(DEFAULT_SEO_DESCRIPTION),
  seoOgImageId: z.string().nullable().default(null),
  robotsTxt: z.string().max(2000).default('User-agent: *\nAllow: /\nSitemap: /sitemap.xml'),

  // Theme
  accentColor: z
    .string()
    .regex(/^#[0-9a-fA-F]{6}$/)
    .default(DEFAULT_ACCENT_COLOR),
  fontFamily: z.enum(['Inter', 'Manrope', 'Geist', 'System']).default('Inter'),

  // Schema.org LocalBusiness JSON-LD toggle
  enableStructuredData: z.boolean().default(true),
});

export type SiteSettings = z.infer<typeof SiteSettings>;

/**
 * Navigation menu items.
 */
export const NavItem = z.object({
  id: z.string(),
  label: z.string().min(1).max(60),
  href: z.string().max(280),
  order: z.number().int().min(0),
  isExternal: z.boolean().default(false),
  parentId: z.string().nullable().default(null),
});

export type NavItem = z.infer<typeof NavItem>;