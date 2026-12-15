import { DEFAULT_ACCENT_COLOR } from '@molodost/shared';

/**
 * Apply the accent color to the document root. Safe to call from any
 * layer; idempotent. Skipped in SSR-like environments where
 * document is undefined.
 */
export function applyAccentColor(hex: string | undefined | null): void {
  if (typeof document === 'undefined') return;
  const value = sanitizeHex(hex) ?? DEFAULT_ACCENT_COLOR;
  const root = document.documentElement;
  const rgb =
    value.length < 6 ? [...value.slice(1, 4)].map((c) => c + c) : value.slice(1, 7).match(/../g)!;
  const [r, g, b] = rgb.map((component) => {
    const n = parseInt(component, 16) / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  });
  const luminance = 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  root.style.setProperty('--on-accent', luminance > 0.179 ? '#000' : '#fff');
  // The hover variant is derived in CSS via `color-mix()` so we don't
  // have to compute it here. We still keep `--color-accent-hover` as
  // a fallback token for any consumer that doesn't use color-mix.
  root.style.setProperty('--color-accent', value);
  root.style.setProperty('--color-accent-hover', deriveLighter(value, 0.16));
}

/**
 * Reset to the default accent \u2014 used when settings delete the
 * SiteSettings row entirely.
 */
export function resetAccentColor(): void {
  applyAccentColor(DEFAULT_ACCENT_COLOR);
}

/**
 * Validate that a string is a 3, 4, 6, or 8 char HEX colour.
 * Returns null when the value doesn't match `#[0-9A-Fa-f]+`.
 * We deliberately accept 3-digit shorthand so admins can type
 * "f00" or "#f00".
 */
export function sanitizeHex(input: unknown): string | null {
  if (typeof input !== 'string') return null;
  const s = input.trim().replace(/^#/, '').toLowerCase();
  if (!/^(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.test(s)) return null;
  return `#${s}`;
}

/**
 * Lighten a HEX colour toward white by `amount` (0..1). Used as a
 * fallback for browsers without `color-mix()` support; the runtime
 * CSS uses color-mix directly so we keep both paths in sync.
 *
 * Algorithm:
 *   1. expand to 6-hex
 *   2. parse r/g/b
 *   3. r' = r + (255 - r) * amount, same for g, b
 *   4. format back to hex
 */
export function deriveLighter(hex: string, amount: number): string {
  const v = sanitizeHex(hex);
  if (v === null) return hex;
  let h = v.slice(1);
  if (h.length === 4) h = h.slice(0, 3);
  if (h.length === 3) {
    h = h
      .split('')
      .map((c) => c + c)
      .join('');
  }
  if (h.length === 8) h = h.slice(0, 6); // same
  if (h.length !== 6) return hex;
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  const mix = (c: number) => Math.round(c + (255 - c) * amount);
  const r2 = Math.max(0, Math.min(255, mix(r)));
  const g2 = Math.max(0, Math.min(255, mix(g)));
  const b2 = Math.max(0, Math.min(255, mix(b)));
  return (
    '#' +
    r2.toString(16).padStart(2, '0') +
    g2.toString(16).padStart(2, '0') +
    b2.toString(16).padStart(2, '0')
  );
}
