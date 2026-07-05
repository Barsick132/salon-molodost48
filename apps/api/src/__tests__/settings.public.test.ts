import { describe, expect, it } from 'vitest';
import type { SiteSettings } from '@prisma/client';
import { safe } from '../routes/settings.public.js';

/**
 * Build a complete SiteSettings row for tests.
 * Prisma's `SiteSettings` type has every column as required; we cast
 * through Partial so the helper stays short.
 */
function row(overrides: Partial<SiteSettings> = {}): SiteSettings {
  return {
    id: 'singleton',
    brandName: 'Молодость',
    brandTagline: 'Салон красоты бизнес-класса',
    logoMediaId: null,
    faviconMediaId: null,
    address: 'г. Липецк, ул. Пушкина 4',
    phones: ['8 (904) 219-19-99'],
    email: 'support@molodost48.ru',
    workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
    socials: {},
    mapProvider: 'yandex',
    mapIframeUrl: '',
    mapZoom: 15,
    mapHidden: false,
    ctaLabel: 'Записаться онлайн',
    ctaUrl: 'https://dikidi.ru/#widget=212727',
    ctaShowInToolbar: true,
    ctaShowInHero: true,
    ctaShowInCtaStripBlock: true,
    ctaShowInFooter: true,
    servicesPageEnabled: true,
    homeServicesSectionEnabled: true,
    servicesInNavEnabled: true,
    seoTitle: 'Молодость',
    seoDescription: 'desc',
    seoOgImageId: null,
    robotsTxt: 'User-agent: *',
    accentColor: '#E11D48',
    fontFamily: 'Inter',
    enableStructuredData: true,
    logoUrl: '',
    faviconUrl: '',
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('api/routes/settings.public — safe() projection', () => {
  it('exposes brand, contact, map, cta, pages, seo, accent, logos', () => {
    const r = safe(row());
    expect(r.brand).toEqual({ name: 'Молодость', tagline: 'Салон красоты бизнес-класса' });
    expect(r.contact.address).toBe('г. Липецк, ул. Пушкина 4');
    expect(r.contact.workingHours).toEqual({
      mode: 'daily',
      daily: { start: '10:00', end: '20:00' },
    });
    expect(r.contact.workingHoursDisplay).toBe('Ежедневно 10:00–20:00');
    expect(r.map).toEqual({ provider: 'yandex', iframeUrl: null, zoom: 15, hidden: false });
    expect(r.cta.label).toBe('Записаться онлайн');
    expect(r.cta.showInToolbar).toBe(true);
    expect(r.cta.showInHero).toBe(true);
    expect(r.cta.showInCtaStripBlock).toBe(true);
    expect(r.cta.showInFooter).toBe(true);
    expect(r.pages).toEqual({
      servicesEnabled: true,
      homeServicesSectionEnabled: true,
      servicesInNavEnabled: true,
    });
    expect(r.seo).toEqual({ title: 'Молодость', description: 'desc' });
    expect(r.accentColor).toBe('#E11D48');
    expect(r.logoUrl).toBeNull();
    expect(r.faviconUrl).toBeNull();
  });

  it('maps empty mapIframeUrl to null (not "")', () => {
    const r = safe(row({ mapIframeUrl: '' }));
    expect(r.map.iframeUrl).toBeNull();
  });

  it('passes through a non-empty mapIframeUrl verbatim', () => {
    const r = safe(row({ mapIframeUrl: 'https://yandex.ru/map-widget/v1/?text=...' }));
    expect(r.map.iframeUrl).toBe('https://yandex.ru/map-widget/v1/?text=...');
  });

  it('maps empty logoUrl/faviconUrl to null', () => {
    const r = safe(row({ logoUrl: '', faviconUrl: '' }));
    expect(r.logoUrl).toBeNull();
    expect(r.faviconUrl).toBeNull();
  });

  it('passes through non-empty logoUrl/faviconUrl', () => {
    const r = safe(row({ logoUrl: '/media/logo.svg', faviconUrl: '/media/favicon.svg' }));
    expect(r.logoUrl).toBe('/media/logo.svg');
    expect(r.faviconUrl).toBe('/media/favicon.svg');
  });

  it('reflects map provider=hidden', () => {
    const r = safe(row({ mapProvider: 'hidden', mapHidden: true }));
    expect(r.map.provider).toBe('hidden');
    expect(r.map.hidden).toBe(true);
  });

  it('reflects map provider=custom', () => {
    const r = safe(row({ mapProvider: 'custom', mapZoom: 17 }));
    expect(r.map.provider).toBe('custom');
    expect(r.map.zoom).toBe(17);
  });

  it('exposes all four CTA visibility flags individually', () => {
    const r = safe(
      row({
        ctaShowInToolbar: false,
        ctaShowInHero: true,
        ctaShowInCtaStripBlock: false,
        ctaShowInFooter: true,
      }),
    );
    expect(r.cta.showInToolbar).toBe(false);
    expect(r.cta.showInHero).toBe(true);
    expect(r.cta.showInCtaStripBlock).toBe(false);
    expect(r.cta.showInFooter).toBe(true);
  });

  it('passes phones array through unchanged', () => {
    const r = safe(row({ phones: ['+7 904 219-19-99', '+7 474 271-93-80'] }));
    expect(r.contact.phones).toEqual(['+7 904 219-19-99', '+7 474 271-93-80']);
  });

  it('does not include any admin-only fields (AuditLog, passwordHash, etc.)', () => {
    // Sanity: the projection must not leak DB columns the public should
    // never see. We spot-check by listing known keys.
    const r = safe(row()) as Record<string, unknown>;
    expect(r).not.toHaveProperty('passwordHash');
    expect(r).not.toHaveProperty('adminSession');
    expect(r).not.toHaveProperty('id');
    expect(r).not.toHaveProperty('updatedAt');
  });
});
