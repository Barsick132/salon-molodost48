/**
 * Shared default values used by both API and web.
 *
 * These are the "factory defaults" applied when the database row is
 * missing or a field is empty. They live in @molodost/shared so that
 * the API seed, admin defaults, integrations plugin and the web
 * Pinia stores all agree on the same starting point.
 *
 * If you change a value here, run `pnpm db:seed` to refresh existing
 * singleton rows (Prisma's @default in schema.prisma only applies on
 * row insert, not update).
 */

// ----- Booking / Dikidi -----
/**
 * The "Записаться онлайн" CTA target.
 *
 * Dikidi's inline booking widget — appending `#widget=212727` opens
 * their modal directly instead of the public company page. This URL
 * is referenced by the schema default, the seed, the integrations
 * plugin fallback, the admin CTA editor and the public Pinia store.
 *
 * Update in ONE place to retarget all booking CTAs across the site.
 */
export const DEFAULT_DIKIDI_URL = 'https://dikidi.ru/#widget=212727';

/**
 * Default label for the booking CTA button.
 */
export const DEFAULT_DIKIDI_BUTTON_LABEL = 'Записаться';

/**
 * Default label for the "Записаться онлайн" CTA in the SiteSettings
 * (the centralised CTA that can be shown in toolbar / banner / footer).
 * Lives separately from Dikidi because this label is part of brand
 * copy rather than the integration itself.
 */
export const DEFAULT_BOOKING_LABEL = 'Записаться онлайн';

// ----- Brand -----
export const DEFAULT_BRAND_NAME = 'Молодость';
export const DEFAULT_BRAND_TAGLINE = 'Салон красоты бизнес-класса';

// ----- Contact -----
export const DEFAULT_ADDRESS = 'г. Липецк, ул. Пушкина 4';
export const DEFAULT_WORKING_HOURS_TEXT = 'пн-пт 10:00–20:00, сб-вс выходной';
export const DEFAULT_PHONES: readonly string[] = [
  '8 (904) 219-19-99',
  '8 (474) 271-93-80',
];
export const DEFAULT_EMAIL = 'support@molodost48.ru';

// ----- SEO -----
export const DEFAULT_SEO_TITLE = 'Молодость — салон красоты в Липецке';
export const DEFAULT_SEO_DESCRIPTION =
  'Салон красоты бизнес-класса в Липецке. Парикмахерский зал, ногтевой сервис, брови и ресницы, косметология.';

// ----- Theme -----
export const DEFAULT_ACCENT_COLOR = '#E11D48';