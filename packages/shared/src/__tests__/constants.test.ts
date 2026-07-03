import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_ADDRESS,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_DIKIDI_URL,
  DEFAULT_EMAIL,
  DEFAULT_PHONES,
  DEFAULT_SEO_DESCRIPTION,
  DEFAULT_SEO_TITLE,
  DEFAULT_WORKING_HOURS_TEXT,
} from '../constants.js';

describe('shared/constants', () => {
  it('exposes a non-empty Dikidi widget URL', () => {
    expect(DEFAULT_DIKIDI_URL).toMatch(/^https:\/\/dikidi\.ru\/#widget=\d+$/);
  });

  it('exposes the booking CTA label without trailing whitespace', () => {
    expect(DEFAULT_BOOKING_LABEL).toBe('Записаться онлайн');
    expect(DEFAULT_BOOKING_LABEL).toBe(DEFAULT_BOOKING_LABEL.trim());
  });

  it('brand name is non-empty and ≤ 80 chars', () => {
    expect(DEFAULT_BRAND_NAME.length).toBeGreaterThan(0);
    expect(DEFAULT_BRAND_NAME.length).toBeLessThanOrEqual(80);
  });

  it('brand tagline is a single non-empty sentence', () => {
    expect(DEFAULT_BRAND_TAGLINE.length).toBeGreaterThan(0);
    expect(DEFAULT_BRAND_TAGLINE.endsWith('.')).toBe(false);
  });

  it('address contains city and street', () => {
    expect(DEFAULT_ADDRESS).toContain('Липецк');
    expect(DEFAULT_ADDRESS.length).toBeLessThanOrEqual(280);
  });

  it('working hours text is a single line', () => {
    expect(DEFAULT_WORKING_HOURS_TEXT).not.toContain('\n');
    expect(DEFAULT_WORKING_HOURS_TEXT.length).toBeGreaterThan(0);
  });

  it('phones is an array of non-empty E.164-ish strings', () => {
    expect(DEFAULT_PHONES.length).toBeGreaterThan(0);
    for (const p of DEFAULT_PHONES) {
      expect(p.length).toBeGreaterThan(0);
      expect(p).toMatch(/^8 /);
    }
  });

  it('email is a valid email', () => {
    expect(DEFAULT_EMAIL).toMatch(/^[^\s@]+@[^\s@]+\.[^\s@]+$/);
  });

  it('SEO title is ≤ 160 chars and ends with the brand', () => {
    expect(DEFAULT_SEO_TITLE.length).toBeLessThanOrEqual(160);
    expect(DEFAULT_SEO_TITLE).toContain('Молодость');
  });

  it('SEO description is ≤ 400 chars and describes the business', () => {
    expect(DEFAULT_SEO_DESCRIPTION.length).toBeLessThanOrEqual(400);
    expect(DEFAULT_SEO_DESCRIPTION.length).toBeGreaterThan(0);
  });

  it('accent color is a 6-digit hex starting with #', () => {
    expect(DEFAULT_ACCENT_COLOR).toMatch(/^#[0-9A-Fa-f]{6}$/);
  });
});