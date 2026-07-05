/**
 * Phone helpers — used by the public ServicesPage to render the
 * "book by phone" CTA in the bottom block. The admin picks one phone
 * from the contact list to be the booking phone; the rest just
 * decide which one to display when the user clicks.
 *
 * Russian display phones start with 8 ("8 (474) 271-93-80"), but
 * click-to-call on mobile expects +7 — we normalise here so the
 * public site doesn't need a per-row display string.
 */

/**
 * Convert a human-readable phone string into a `tel:+...` href.
 * - Strips everything that isn't a digit.
 * - If the result has 11 digits and starts with 8, replaces the 8
 *   with 7 (Russian local → international click-to-call).
 * - Empty / no-digits input → ''.
 */
export function phoneToTel(display: string): string {
  const digits = display.replace(/\D/g, '');
  if (!digits) return '';
  const normalised =
    digits.startsWith('8') && digits.length === 11 ? '7' + digits.slice(1) : digits;
  return `tel:+${normalised}`;
}

/**
 * Pick the booking phone the services module should show.
 * - Prefer an explicit `servicesPhone` when set (admin radio).
 * - Otherwise fall back to the first non-empty entry in `phones`.
 * - Empty when neither is set.
 */
export function pickBookingPhone(
  servicesPhone: string | null | undefined,
  phones: readonly string[],
): string {
  if (servicesPhone && servicesPhone.trim()) return servicesPhone;
  for (const p of phones) {
    if (p && p.trim()) return p;
  }
  return '';
}
