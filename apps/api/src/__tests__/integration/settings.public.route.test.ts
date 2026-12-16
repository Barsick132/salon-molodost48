import { describe, expect, it } from 'vitest';
import settingsPublicRoute from '../../routes/settings.public.js';
import { buildTestApp } from '../helpers/mini-app.js';

/**
 * Build a fake SiteSettings row for injection. We only need the
 * columns the public route reads + the new ones from Round 3
 * (ctaShowInHero, ctaShowInCtaStripBlock). Cast to `any` to avoid
 * the test carrying every Prisma column.
 */
function buildRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'singleton',
    brandName: 'Молодость',
    brandTagline: 'Салон красоты бизнес-класса',
    address: 'г. Липецк, ул. Пушкина 4',
    phones: ['8 (904) 219-19-99'],
    email: 'support@molodost48.ru',
    workingHoursText: 'пн-пт 10:00–20:00',
    socials: { vk: 'https://vk.com/molodost48' },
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
    seoDescription: 'Салон красоты бизнес-класса',
    logoUrl: '',
    faviconUrl: '',
    ...overrides,
  };
}

function fakePrismaWith(row: Record<string, unknown>) {
  return {
    siteSettings: {
      upsert: async () => row,
      findUnique: async () => row,
    },
  };
}

describe('GET /api/settings — public route (integration)', () => {
  it('returns 200 and the full public projection', async () => {
    const row = buildRow();
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['cache-control']).toContain('max-age=60');
    const body = res.json();
    expect(body.brand.name).toBe('Молодость');
    expect(body.contact.address).toBe('г. Липецк, ул. Пушкина 4');
    expect(body.cta.label).toBe('Записаться онлайн');
    expect(body.cta.showInToolbar).toBe(true);
    expect(body.cta.showInHero).toBe(true);
    expect(body.cta.showInCtaStripBlock).toBe(true);
    expect(body.cta.showInFooter).toBe(true);
    expect(body.seo.title).toBe('Молодость');
  });

  it('reflects per-surface CTA flags exactly as stored', async () => {
    const row = buildRow({
      ctaShowInToolbar: false,
      ctaShowInHero: true,
      ctaShowInCtaStripBlock: false,
      ctaShowInFooter: true,
    });
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    expect(res.statusCode).toBe(200);
    const cta = res.json().cta;
    expect(cta.showInToolbar).toBe(false);
    expect(cta.showInHero).toBe(true);
    expect(cta.showInCtaStripBlock).toBe(false);
    expect(cta.showInFooter).toBe(true);
  });

  it('exposes map.provider=custom + a non-empty iframeUrl', async () => {
    const row = buildRow({
      mapProvider: 'custom',
      mapIframeUrl: 'https://yandex.ru/map-widget/v1/?text=lipetsk',
      mapZoom: 17,
    });
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    const map = res.json().map;
    expect(map.provider).toBe('custom');
    expect(map.iframeUrl).toBe('https://yandex.ru/map-widget/v1/?text=lipetsk');
    expect(map.zoom).toBe(17);
  });

  it('exposes map.provider=hidden with hidden=true', async () => {
    const row = buildRow({ mapProvider: 'hidden', mapHidden: true });
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    const map = res.json().map;
    expect(map.provider).toBe('hidden');
    expect(map.hidden).toBe(true);
  });

  it('returns null logoUrl/faviconUrl when stored as empty strings', async () => {
    const row = buildRow({ logoUrl: '', faviconUrl: '' });
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    const body = res.json();
    expect(body.logoUrl).toBeNull();
    expect(body.faviconUrl).toBeNull();
  });

  it('derives menu visibility from the module and keeps the home preference', async () => {
    const row = buildRow({
      servicesPageEnabled: false,
      homeServicesSectionEnabled: true,
      servicesInNavEnabled: true,
    });
    const app = await buildTestApp((app) => {
      app.decorate('prisma', fakePrismaWith(row) as never);
      return app.register(settingsPublicRoute, { prefix: '/api' });
    });
    const res = await app.inject({ method: 'GET', url: '/api/settings' });
    expect(res.json().pages).toEqual({
      servicesEnabled: false,
      homeServicesSectionEnabled: true,
      servicesInNavEnabled: false,
    });
  });
});
