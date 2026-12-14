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
      pages: { servicesEnabled: false, servicesInNavEnabled: true },
      servicesSection: { title: 'Цены', subtitle: 'Услуги' },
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
      blocks: blocks.slice(1).map(({ enabled, ...block }) => block),
    });
    expect(defaultBlocks()[0]).toMatchObject({ id: blocks[0]!.id, enabled: true });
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
