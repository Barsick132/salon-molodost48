import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

/**
 * Stub the @/api/client module before importing the store. We use
 * vi.mock with a factory so vitest hoists the mock automatically.
 */
vi.mock('../../api/client.js', () => ({
  api: vi.fn(),
  ApiError: class MockApiError extends Error {
    status: number;
    code: string;
    details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

import { api } from '../../api/client.js';
import { useSiteStore, type SiteSettings } from '../../stores/site.js';

const mockedApi = vi.mocked(api);

describe('web/stores/site — useSiteStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('starts with default settings (loaded=false)', () => {
    const store = useSiteStore();
    expect(store.settings.loaded).toBe(false);
    expect(store.settings.brand.name).toBe('Молодость');
    expect(store.settings.cta.showInToolbar).toBe(true);
    expect(store.settings.cta.showInHero).toBe(true);
    expect(store.settings.cta.showInCtaStripBlock).toBe(true);
    expect(store.settings.cta.showInFooter).toBe(true);
  });

  it('fetches settings and merges them into the store', async () => {
    const serverData: Omit<SiteSettings, 'loaded'> = {
      brand: { name: 'Салон', tagline: 'Премиум' },
      contact: {
        address: 'г. Липецк',
        phones: ['+7 (904) 000-00-00'],
        email: 'a@b.co',
        workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
        workingHoursDisplay: 'Ежедневно 10:00–20:00',
        socials: { vk: 'https://vk.com/x' },
      },
      map: { provider: 'yandex', iframeUrl: null, zoom: 17, hidden: false },
      cta: {
        label: 'Записаться онлайн',
        url: 'https://dikidi.ru/#widget=212727',
        showInToolbar: true,
        showInHero: true,
        showInCtaStripBlock: false,
        showInFooter: false,
      },
      pages: {
        servicesEnabled: true,
        homeServicesSectionEnabled: true,
        servicesInNavEnabled: true,
      },
      servicesSection: { subtitle: 'Услуги', title: 'Полный спектр.', description: '' },
      seo: { title: 'Title', description: 'Desc' },
      accentColor: '#E11D48',
      logoUrl: '/media/logo.svg',
      faviconUrl: '/media/favicon.svg',
    };
    mockedApi.mockResolvedValueOnce(serverData);

    const store = useSiteStore();
    await store.fetch();
    expect(mockedApi).toHaveBeenCalledWith('/settings');
    expect(store.settings.loaded).toBe(true);
    expect(store.settings.brand.name).toBe('Салон');
    expect(store.settings.contact.phones).toEqual(['+7 (904) 000-00-00']);
    expect(store.settings.cta.showInCtaStripBlock).toBe(false);
    expect(store.settings.logoUrl).toBe('/media/logo.svg');
    expect(store.error).toBeNull();
  });

  it('does not re-fetch when already loaded (unless force=true)', async () => {
    mockedApi.mockResolvedValueOnce({
      brand: { name: 'X', tagline: 'Y' },
      contact: {
        address: '',
        phones: [],
        servicesPhone: '',
        email: '',
        workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
        workingHoursDisplay: '',
        socials: {},
      },
      map: { provider: 'yandex', iframeUrl: null, zoom: 15, hidden: false },
      cta: {
        label: 'L',
        url: 'U',
        showInToolbar: true,
        showInHero: true,
        showInCtaStripBlock: true,
        showInFooter: true,
      },
      pages: {
        servicesEnabled: true,
        homeServicesSectionEnabled: true,
        servicesInNavEnabled: true,
      },
      servicesSection: { subtitle: 'Услуги', title: 'Полный спектр.', description: '' },
      seo: { title: '', description: '' },
      accentColor: '#000000',
      logoUrl: null,
      faviconUrl: null,
    });

    const store = useSiteStore();
    await store.fetch();
    await store.fetch(); // should be a no-op
    expect(mockedApi).toHaveBeenCalledTimes(1);
  });

  it('re-fetches when force=true is passed', async () => {
    mockedApi.mockResolvedValue({
      brand: { name: 'X', tagline: 'Y' },
      contact: {
        address: '',
        phones: [],
        servicesPhone: '',
        email: '',
        workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
        workingHoursDisplay: '',
        socials: {},
      },
      map: { provider: 'yandex', iframeUrl: null, zoom: 15, hidden: false },
      cta: {
        label: 'L',
        url: 'U',
        showInToolbar: true,
        showInHero: true,
        showInCtaStripBlock: true,
        showInFooter: true,
      },
      pages: {
        servicesEnabled: true,
        homeServicesSectionEnabled: true,
        servicesInNavEnabled: true,
      },
      servicesSection: { subtitle: 'Услуги', title: 'Полный спектр.', description: '' },
      seo: { title: '', description: '' },
      accentColor: '#000000',
      logoUrl: null,
      faviconUrl: null,
    });

    const store = useSiteStore();
    await store.fetch();
    await store.fetch(true);
    expect(mockedApi).toHaveBeenCalledTimes(2);
  });

  it('records error.message but still marks loaded=true on fetch failure', async () => {
    mockedApi.mockRejectedValueOnce(new Error('network down'));
    const store = useSiteStore();
    await store.fetch();
    expect(store.error).toBe('network down');
    // We mark loaded=true so we don't refetch every render
    expect(store.settings.loaded).toBe(true);
  });

  it('falls back to a generic error message for non-Error rejections', async () => {
    mockedApi.mockRejectedValueOnce('plain string error');
    const store = useSiteStore();
    await store.fetch();
    expect(store.error).toBe('site settings load failed');
  });
});
