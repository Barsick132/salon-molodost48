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
} from '../constants.js';
import {
  BrandDto,
  ContactDto,
  CtaDto,
  DEFAULT_SITE_SETTINGS,
  MapDto,
  DEFAULT_WORKING_HOURS,
  VisibilityDto,
} from '../site.js';

describe('shared/site — ContactDto', () => {
  it('accepts an empty body (every field optional)', () => {
    const r = ContactDto.parse({});
    expect(r).toEqual({});
  });

  it('rejects an address longer than 300 chars', () => {
    expect(() => ContactDto.parse({ address: 'x'.repeat(301) })).toThrow();
  });

  it('accepts an address of exactly 300 chars', () => {
    const r = ContactDto.parse({ address: 'x'.repeat(300) });
    expect(r.address?.length).toBe(300);
  });

  it('caps phones at 10 entries of 40 chars each', () => {
    const phones = Array.from({ length: 10 }, () => '8 (474) 271-93-80');
    expect(ContactDto.parse({ phones }).phones?.length).toBe(10);
    expect(() => ContactDto.parse({ phones: Array.from({ length: 11 }, () => '8') })).toThrow();
    expect(() => ContactDto.parse({ phones: ['x'.repeat(41)] })).toThrow();
  });

  it('accepts a servicesPhone string up to 40 chars (matches a phones entry)', () => {
    expect(ContactDto.parse({ servicesPhone: '8 (474) 271-93-80' }).servicesPhone).toBe(
      '8 (474) 271-93-80',
    );
    // Empty is the "fall back to first phone" signal.
    expect(ContactDto.parse({ servicesPhone: '' }).servicesPhone).toBe('');
  });

  it('rejects servicesPhone longer than 40 chars', () => {
    expect(() => ContactDto.parse({ servicesPhone: 'x'.repeat(41) })).toThrow();
  });

  it('rejects an invalid email', () => {
    expect(() => ContactDto.parse({ email: 'not-an-email' })).toThrow();
    expect(ContactDto.parse({ email: '' }).email).toBe(''); // Remove a previously saved address.
    expect(() => ContactDto.parse({ email: 'a@b.c' })).toThrow(); // 1-char TLD not allowed
    expect(() => ContactDto.parse({ email: 'a@b.co' })).not.toThrow();
    expect(() => ContactDto.parse({ email: 'support@molodost48.ru' })).not.toThrow();
  });

  it('accepts a structured workingHours schedule (daily)', () => {
    const r = ContactDto.parse({
      workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
    });
    expect(r.workingHours).toEqual({ mode: 'daily', daily: { start: '10:00', end: '20:00' } });
  });

  it('rejects a malformed workingHours schedule (bad time format)', () => {
    expect(() =>
      ContactDto.parse({
        workingHours: { mode: 'daily', daily: { start: '25:00', end: '20:00' } },
      }),
    ).toThrow();
  });

  it('rejects a weekly workingHours with the wrong number of days', () => {
    expect(() =>
      ContactDto.parse({
        workingHours: {
          mode: 'weekly',
          weekly: [{ day: 0, isClosed: true }], // only 1, not 7
        },
      }),
    ).toThrow();
  });

  it('accepts socials as a record of urls or empty strings', () => {
    const r = ContactDto.parse({
      socials: { vk: 'https://vk.com/x', telegram: '' },
    });
    expect(r.socials?.vk).toBe('https://vk.com/x');
    expect(r.socials?.telegram).toBe('');
  });

  it('rejects social entries that are neither valid urls nor empty', () => {
    expect(() => ContactDto.parse({ socials: { invalid: 'not a url' } })).toThrow();
  });

  it('rejects a workingHours object with a non-existent mode', () => {
    expect(() => ContactDto.parse({ workingHours: { mode: 'monthly' } })).toThrow();
  });
});

describe('shared/site — MapDto', () => {
  it('accepts the three provider enum values', () => {
    expect(MapDto.parse({ provider: 'yandex' }).provider).toBe('yandex');
    expect(MapDto.parse({ provider: 'custom' }).provider).toBe('custom');
    expect(MapDto.parse({ provider: 'hidden' }).provider).toBe('hidden');
  });

  it('rejects an unknown provider', () => {
    expect(() => MapDto.parse({ provider: 'osm' })).toThrow();
  });

  it('accepts zoom values in 1..21', () => {
    expect(MapDto.parse({ zoom: 1 }).zoom).toBe(1);
    expect(MapDto.parse({ zoom: 21 }).zoom).toBe(21);
    expect(() => MapDto.parse({ zoom: 0 })).toThrow();
    expect(() => MapDto.parse({ zoom: 22 })).toThrow();
  });

  it('rejects iframeUrl longer than 2000 chars', () => {
    expect(() => MapDto.parse({ iframeUrl: 'https://x'.padEnd(2001, 'x') })).toThrow();
  });

  it('accepts an empty object', () => {
    expect(MapDto.parse({})).toEqual({});
  });
});

describe('shared/site — VisibilityDto', () => {
  it('accepts an empty body', () => {
    expect(VisibilityDto.parse({})).toEqual({});
  });

  it('accepts module and home visibility, ignoring legacy menu overrides', () => {
    const r = VisibilityDto.parse({
      servicesPageEnabled: false,
      homeServicesSectionEnabled: true,
      servicesInNavEnabled: false,
    });
    expect(r.servicesPageEnabled).toBe(false);
    expect(r.homeServicesSectionEnabled).toBe(true);
    expect(r).not.toHaveProperty('servicesInNavEnabled');
  });

  it('rejects non-boolean flag values', () => {
    expect(() =>
      VisibilityDto.parse({ servicesPageEnabled: 'yes' as unknown as boolean }),
    ).toThrow();
  });
});

describe('shared/site — BrandDto', () => {
  it('caps brandName at 120 chars', () => {
    expect(() => BrandDto.parse({ brandName: 'x'.repeat(121) })).toThrow();
    expect(BrandDto.parse({ brandName: 'x'.repeat(120) }).brandName?.length).toBe(120);
  });

  it('caps brandTagline at 300 chars', () => {
    expect(() => BrandDto.parse({ brandTagline: 'x'.repeat(301) })).toThrow();
  });

  it('caps seoTitle at 300 chars', () => {
    expect(() => BrandDto.parse({ seoTitle: 'x'.repeat(301) })).toThrow();
  });

  it('caps seoDescription at 1000 chars', () => {
    expect(() => BrandDto.parse({ seoDescription: 'x'.repeat(1001) })).toThrow();
  });

  it('rejects malformed hex colour', () => {
    expect(() => BrandDto.parse({ accentColor: 'red' })).toThrow();
    expect(() => BrandDto.parse({ accentColor: 'E11D48' })).toThrow(); // missing #
    expect(() => BrandDto.parse({ accentColor: '#FFFFF' })).toThrow();
    expect(() => BrandDto.parse({ accentColor: '#FFAABB0' })).toThrow();
    expect(() => BrandDto.parse({ brandName: '   ' })).toThrow();
    expect(() => BrandDto.parse({ accentColor: '#FFF' })).not.toThrow();
    expect(() => BrandDto.parse({ accentColor: '#E11D48' })).not.toThrow();
    expect(() => BrandDto.parse({ accentColor: '#E11D48FF' })).not.toThrow();
  });

  it('caps logoUrl/faviconUrl at 500 chars', () => {
    expect(() => BrandDto.parse({ logoUrl: 'x'.repeat(501) })).toThrow();
    expect(() => BrandDto.parse({ faviconUrl: 'x'.repeat(501) })).toThrow();
  });

  it('accepts an empty body', () => {
    expect(BrandDto.parse({})).toEqual({});
  });
});

describe('shared/site — CtaDto', () => {
  it('caps ctaLabel at 60 chars', () => {
    expect(() => CtaDto.parse({ ctaLabel: 'x'.repeat(61) })).toThrow();
    expect(CtaDto.parse({ ctaLabel: 'x'.repeat(60) }).ctaLabel?.length).toBe(60);
  });

  it('caps ctaUrl at 500 chars', () => {
    expect(() => CtaDto.parse({ ctaUrl: 'x'.repeat(501) })).toThrow();
  });

  it('accepts the four visibility flags', () => {
    const r = CtaDto.parse({
      ctaShowInToolbar: true,
      ctaShowInHero: false,
      ctaShowInCtaStripBlock: true,
      ctaShowInFooter: false,
    });
    expect(r.ctaShowInHero).toBe(false);
  });

  it('rejects non-boolean visibility flag', () => {
    expect(() => CtaDto.parse({ ctaShowInToolbar: 1 as unknown as boolean })).toThrow();
  });

  it('accepts an empty body', () => {
    expect(CtaDto.parse({})).toEqual({});
  });
});

describe('shared/site — DEFAULT_SITE_SETTINGS', () => {
  it('mirrors the canonical shared constants', () => {
    expect(DEFAULT_SITE_SETTINGS.brandName).toBe(DEFAULT_BRAND_NAME);
    expect(DEFAULT_SITE_SETTINGS.brandTagline).toBe(DEFAULT_BRAND_TAGLINE);
    expect(DEFAULT_SITE_SETTINGS.address).toBe(DEFAULT_ADDRESS);
    expect(DEFAULT_SITE_SETTINGS.phones).toEqual([...DEFAULT_PHONES]);
    expect(DEFAULT_SITE_SETTINGS.email).toBe(DEFAULT_EMAIL);
    expect(DEFAULT_SITE_SETTINGS.workingHours).toEqual(DEFAULT_WORKING_HOURS);
    expect(DEFAULT_SITE_SETTINGS.seoTitle).toBe(DEFAULT_SEO_TITLE);
    expect(DEFAULT_SITE_SETTINGS.seoDescription).toBe(DEFAULT_SEO_DESCRIPTION);
    expect(DEFAULT_SITE_SETTINGS.accentColor).toBe(DEFAULT_ACCENT_COLOR);
  });

  it('uses the centralised booking CTA defaults', () => {
    expect(DEFAULT_SITE_SETTINGS.ctaLabel).toBe(DEFAULT_BOOKING_LABEL);
    expect(DEFAULT_SITE_SETTINGS.ctaUrl).toBe(DEFAULT_DIKIDI_URL);
  });

  it('enables every CTA visibility flag by default', () => {
    expect(DEFAULT_SITE_SETTINGS.ctaShowInToolbar).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.ctaShowInHero).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.ctaShowInCtaStripBlock).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.ctaShowInFooter).toBe(true);
  });

  it('defaults to the yandex map with zoom 15 and hidden=false', () => {
    expect(DEFAULT_SITE_SETTINGS.mapProvider).toBe('yandex');
    expect(DEFAULT_SITE_SETTINGS.mapZoom).toBe(15);
    expect(DEFAULT_SITE_SETTINGS.mapHidden).toBe(false);
  });

  it('enables every service visibility flag by default', () => {
    expect(DEFAULT_SITE_SETTINGS.servicesPageEnabled).toBe(true);
    expect(DEFAULT_SITE_SETTINGS.homeServicesSectionEnabled).toBe(true);
  });
});
