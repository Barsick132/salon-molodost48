import { describe, expect, it } from 'vitest';
import { blocksRoute, defaultBlocks, defaultSettings, settingsRoute } from '../../../sites/content';
import { HttpError } from '../../../sites/http';

const url = (path: string) => new URL(path, 'https://salon.example');

describe('Sites settings', () => {
  it('maps admin fields to the public DTO without resetting unrelated options', () => {
    const settings = defaultSettings();
    const update = (section: string, data: unknown) =>
      settingsRoute(settings, url('/api/admin/site/' + section), 'PUT', data);

    update('brand', { brandName: 'Салон', logoUrl: '/media/logo.png', seoTitle: 'Салон в Липецке' });
    update('brand', { accentColor: '#112233' });
    update('cta', { ctaShowInHero: false, ctaUrl: '/contacts' });
    update('visibility', { servicesPageEnabled: false });
    update('services-section', { title: 'Цены' });
    update('map', { provider: 'custom', iframeUrl: 'https://maps.example/embed' });

    expect(settingsRoute(settings, url('/api/settings'), 'GET', null)).toMatchObject({
      brand: { name: 'Салон' },
      logoUrl: '/media/logo.png',
      accentColor: '#112233',
      seo: { title: 'Салон в Липецке' },
      cta: { showInHero: false, showInToolbar: true, url: '/contacts' },
      pages: { servicesEnabled: false, servicesInNavEnabled: false },
      servicesSection: { title: 'Цены', subtitle: '' },
      map: { provider: 'custom', iframeUrl: 'https://maps.example/embed' },
    });
    expect(settingsRoute(settings, url('/api/admin/site'), 'GET', null)).toMatchObject({
      brandName: 'Салон',
      servicesPageEnabled: false,
      ctaShowInHero: false,
      servicesSectionTitle: 'Цены',
    });
    update('brand', { logoUrl: '' });
    expect(settings.logoUrl).toBeNull();
    expect(defaultSettings().servicesSection.title).not.toBe('Цены');
  });

  it('ignores old menu overrides and preserves the home block across module changes', () => {
    const settings = defaultSettings();
    settings.pages.servicesInNavEnabled = false;
    const update = (patch: object) =>
      settingsRoute(settings, url('/api/admin/site/visibility'), 'PUT', patch);
    const read = () => settingsRoute(settings, url('/api/settings'), 'GET', null);
    expect(read()).toMatchObject({ pages: { servicesInNavEnabled: true } });
    expect(settingsRoute(settings, url('/api/admin/site'), 'GET', null)).toMatchObject({
      servicesInNavEnabled: true,
    });
    update({ homeServicesSectionEnabled: false });
    update({ servicesPageEnabled: false, servicesInNavEnabled: true });
    expect(read()).toMatchObject({ pages: { servicesEnabled: false, servicesInNavEnabled: false } });
    update({ servicesPageEnabled: true, servicesInNavEnabled: false });
    expect(read()).toMatchObject({
      pages: { servicesEnabled: true, servicesInNavEnabled: true, homeServicesSectionEnabled: false },
    });
  });

  it('uses the bundled mark, accepts bundled assets and can remove both images', () => {
    const s = defaultSettings();
    const endpoint = url('/api/admin/site/brand');
    expect(s.logoUrl).toBe('/images/mark.svg');
    settingsRoute(s, endpoint, 'PUT', { logoUrl: '/images/women.webp', faviconUrl: '/images/mark.svg' });
    expect(s.logoUrl).toBe('/images/women.webp');
    settingsRoute(s, endpoint, 'PUT', { logoUrl: '', faviconUrl: '' });
    expect(s).toMatchObject({ logoUrl: null, faviconUrl: null });
  });

  it('allows clearing contact details without leaving orphaned links', () => {
    const s = defaultSettings();
    settingsRoute(s, url('/api/admin/site/contact'), 'PUT', {
      phones: [], email: '', socials: { telegram: '' },
    });
    expect(s.contact).toMatchObject({ phones: [], servicesPhone: '', email: '', socials: {} });
  });

  it('requires a valid destination and label when enabling booking', () => {
    const s = defaultSettings();
    const update = (patch: object) => settingsRoute(s, url('/api/admin/site/cta'), 'PUT', patch);
    expect(() => update({ ctaUrl: '  ' })).toThrow(HttpError);
    expect(() => update({ ctaUrl: '#' })).toThrow(HttpError);
    update({ ctaUrl: '', ctaLabel: '', ctaShowInToolbar: false, ctaShowInHero: false,
      ctaShowInCtaStripBlock: false, ctaShowInFooter: false });
    expect(() => update({ ctaShowInToolbar: true })).toThrow(HttpError);
    expect(s.cta.showInToolbar).toBe(false);
    update({ ctaUrl: 'tel:+79001234567', ctaLabel: 'Позвонить', ctaShowInToolbar: true });
    expect(s.cta.showInToolbar).toBe(true);
  });

  it('hides and restores the map when the admin changes provider', () => {
    const settings = defaultSettings();
    const endpoint = url('/api/admin/site/map');
    settingsRoute(settings, endpoint, 'PUT', { provider: 'hidden' });
    expect(settings.map.hidden).toBe(true);
    settingsRoute(settings, endpoint, 'PUT', { provider: 'yandex' });
    expect(settings.map.hidden).toBe(false);
  });

  it('updates the displayed schedule and clears removed booking numbers', () => {
    const settings = defaultSettings();
    const update = (patch: unknown) =>
      settingsRoute(settings, url('/api/admin/site/contact'), 'PUT', patch);
    update({
      phones: ['111', '222'],
      servicesPhone: '222',
      workingHours: { mode: 'daily', daily: { start: '09:15', end: '18:30' } },
    });
    expect(settings.contact.servicesPhone).toBe('222');
    update({ phones: ['111'] });
    expect(settings.contact).toMatchObject({
      servicesPhone: '',
      workingHoursDisplay: 'Ежедневно 09:15–18:30',
    });
  });

  it.each([
    ['cta', { ctaUrl: 'javascript:alert(1)' }],
    ['cta', { ctaUrl: '//another.example' }],
    ['cta', { ctaUrl: '/\\another.example' }],
    ['brand', { brandName: 'Изменение', faviconUrl: 'data:text/html,hello' }],
    ['map', { provider: 'custom', iframeUrl: 'javascript:alert(2)' }],
    ['contact', { socials: { vk: 'javascript:alert(3)' } }],
  ] as const)('rejects unsafe URLs without changing %s', (section, patch) => {
    const settings = defaultSettings();
    expect(() =>
      settingsRoute(settings, url('/api/admin/site/' + section), 'PUT', patch),
    ).toThrow(HttpError);
    expect(settings).toEqual(defaultSettings());
  });
});

describe('Sites blocks', () => {
  const admin = '/api/admin/blocks';
  it('preserves an uploaded photo on partial edits and hides disabled blocks', () => {
    const blocks = defaultBlocks();
    const hero = url(admin + '/' + blocks[0]!.id);
    blocksRoute(blocks, hero, 'PATCH', { payload: { imageUrl: '/media/photo.webp' } });
    blocksRoute(blocks, hero, 'PATCH', { enabled: false, payload: { lead: 'Новый текст' } });
    expect(blocks[0]).toMatchObject({
      enabled: false,
      payload: { imageUrl: '/media/photo.webp', lead: 'Новый текст' },
    });
    expect(blocksRoute(blocks, url(admin), 'GET', null)).toEqual({ blocks });
    expect(blocksRoute(blocks, url('/api/blocks'), 'GET', null)).toEqual({
      blocks: blocks.slice(1).filter(b => b.enabled).map(({ enabled, ...block }) => block),
    });
    expect(defaultBlocks()[0]).toMatchObject({ id: blocks[0]!.id, enabled: true });
  });

  it('preserves a reordered gallery and per-block motion without trusting photo URLs', () => {
    const blocks = defaultBlocks();
    const hero = url(admin + '/' + blocks[0]!.id);
    const slides = ['/media/second.webp', '/images/copper.webp'];
    blocksRoute(blocks, hero, 'PATCH', { payload: { motion: false, slides } });
    blocksRoute(blocks, hero, 'PATCH', { payload: { lead: 'Салон' } });
    expect(blocks[0]).toMatchObject({ payload: { motion: false, slides, lead: 'Салон' } });
    expect(() =>
      blocksRoute(blocks, hero, 'PATCH', { payload: { slides: ['javascript:1'] } }),
    ).toThrow(HttpError);
    expect(blocks[0]).toMatchObject({ payload: { slides } });
    blocksRoute(blocks, hero, 'PATCH', { payload: { motion: true, imageUrl: '', slides: [] } });
    expect(blocks[0]).toMatchObject({ payload: { motion: true, imageUrl: '', slides: [] } });
  });

  it('creates, reorders, deletes and restores the initial list', () => {
    const blocks = defaultBlocks();
    blocksRoute(blocks, url(admin), 'POST', { type: 'cta-strip', payload: { title: 'Запись' } });
    const added = blocks.at(-1)!;
    const orderedIds = blocks.map((block) => block.id).reverse();
    blocksRoute(blocks, url(admin + '/reorder'), 'POST', { orderedIds });
    expect(blocksRoute(blocks, url(admin), 'GET', null)).toEqual({
      blocks: [...blocks].reverse(),
    });
    expect(added.order).toBe(0);
    blocksRoute(blocks, url(admin + '/' + added.id), 'DELETE', null);
    expect(blocks).toHaveLength(4);
    blocksRoute(blocks, url(admin + '/reset-defaults'), 'POST', null);
    expect(blocks).toEqual(defaultBlocks());
  });

  it('rejects malformed edits and duplicate IDs before mutating the list', () => {
    const blocks = defaultBlocks();
    const hero = url(admin + '/' + blocks[0]!.id);
    expect(() =>
      blocksRoute(blocks, hero, 'PATCH', { payload: { secondaryCtaHref: 'javascript:1' } }),
    ).toThrow(HttpError);
    expect(() =>
      blocksRoute(blocks, url(admin), 'POST', { type: 'stats', payload: { items: [] } }),
    ).toThrow();
    expect(() =>
      blocksRoute(blocks, url(admin + '/reorder'), 'POST', {
        orderedIds: blocks.map(() => blocks[0]!.id),
      }),
    ).toThrow(HttpError);
    expect(blocks).toEqual(defaultBlocks());
  });
});
