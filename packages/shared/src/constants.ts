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
 * is the SINGLE SOURCE OF TRUTH for the booking destination across
 * the site: SiteSettings.ctaUrl, the public Pinia store default, and
 * the admin CTA editor all read from here.
 *
 * Update in ONE place to retarget all booking CTAs across the site.
 * (The Prisma schema @default carries an inlined SQL literal that
 *  must match this value — keep them in sync.)
 */
export const DEFAULT_DIKIDI_URL = 'https://dikidi.ru/#widget=212727';

/**
 * Default label for the centralised "Записаться онлайн" CTA.
 *
 * This is the SINGLE SOURCE OF TRUTH for the booking button label —
 * SiteSettings.ctaLabel, the public Pinia store default, and the
 * admin CTA editor all read from here. The hero/cта-strip landing
 * blocks used to have their own copies; those were removed because
 * the CTA is now configured globally in SiteSettings.
 */
export const DEFAULT_BOOKING_LABEL = 'Записаться онлайн';

// ----- Brand -----
export const DEFAULT_BRAND_NAME = 'Молодость';
export const DEFAULT_BRAND_TAGLINE = 'Салон красоты бизнес-класса';

// ----- Contact -----
export const DEFAULT_ADDRESS = 'г. Липецк, ул. Пушкина 4';
export const DEFAULT_WORKING_HOURS_TEXT = 'пн-пт 10:00–20:00, сб-вс выходной';
export const DEFAULT_PHONES: readonly string[] = ['8 (904) 219-19-99', '8 (474) 271-93-80'];
export const DEFAULT_EMAIL = 'support@molodost48.ru';

// ----- SEO -----
export const DEFAULT_SEO_TITLE = 'Молодость — салон красоты в Липецке';
export const DEFAULT_SEO_DESCRIPTION =
  'Салон красоты бизнес-класса в Липецке. Парикмахерский зал, ногтевой сервис, брови и ресницы, косметология.';

// ----- Theme -----
// Rose-600. The admin can override this in SettingsPage (writes to
// SiteSettings.accentColor) and the chosen value is then applied to
// the document root via utils/accent.ts → applyAccentColor().
export const DEFAULT_ACCENT_COLOR = '#E11D48';
