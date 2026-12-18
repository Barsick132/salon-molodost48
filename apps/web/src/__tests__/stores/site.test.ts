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

/**
 * Helpers used by the tests below. They produce a full public
 * SiteSettings-shaped object with sensible defaults; the test
 * overrides only the fields it cares about. Keeps the test
 * bodies focused on what's actually under test.
 */
function serverSettings(overrides: Record<string, any> = {}): any {
  const defaults = {
    brand: { name: '', tagline: '' },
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
    accentColor: '#E11D48',
    logoUrl: null,
    faviconUrl: null,
  };
  // Deep-merge: tests can override any nested key without losing
  // siblings (e.g. { cta: { showInCtaStripBlock: false } } keeps
  // the other CTA flags).
  return {
    ...defaults,
    ...overrides,
    contact: { ...defaults.contact, ...(overrides.contact || {}) },
    map: { ...defaults.map, ...(overrides.map || {}) },
    cta: { ...defaults.cta, ...(overrides.cta || {}) },
    pages: { ...defaults.pages, ...(overrides.pages || {}) },
  };
}
function emptyServerSettings(overrides: Record<string, any> = {}): any {
  return serverSettings(overrides);
}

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
      ...serverSettings({
        brand: { name: 'Салон', tagline: 'Премиум' },
        contact: {
          address: 'г. Липецк',
          phones: ['+7 (904) 000-00-00'],
          email: 'a@b.co',
          workingHoursDisplay: 'Ежедневно 10:00–20:00',
          socials: { vk: 'https://vk.com/x' },
        },
        map: { zoom: 17 },
        cta: { showInCtaStripBlock: false, showInFooter: false },
        seo: { title: 'Title', description: 'Desc' },
        logoUrl: '/media/logo.svg',
        faviconUrl: '/media/favicon.svg',
      }),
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
      ...emptyServerSettings({ accentColor: '#000000' }),
    });

    const store = useSiteStore();
    await store.fetch();
    await store.fetch(); // should be a no-op
    expect(mockedApi).toHaveBeenCalledTimes(1);
  });

  it('shares an unfinished settings request across concurrent callers', async () => {
    const store = useSiteStore();
    mockedApi.mockResolvedValueOnce(serverSettings());
    await Promise.all([store.fetch(), store.fetch()]);
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(store.settings.loaded).toBe(true);
  });

  it('does not let an older response overwrite a forced refresh', async () => {
    const store = useSiteStore();
    let finish!: (value: unknown) => void;
    mockedApi.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    const first = store.fetch();
    mockedApi.mockResolvedValueOnce(serverSettings({ accentColor: '#123456' }));
    await store.fetch(true);
    finish(serverSettings({ accentColor: '#abcdef' }));
    await first;
    expect(store.settings.accentColor).toBe('#123456');
    expect(store.error).toBeNull();
  });

  it.each(['success', 'failure'])(
    'holds all callers until the newer refresh resolves after a discarded %s',
    async (outcome) => {
      const store = useSiteStore();
      let finishFirst!: () => void;
      let finishLatest!: (settings: unknown) => void;
      mockedApi
        .mockReturnValueOnce(
          new Promise((resolve, reject) => {
            finishFirst = () =>
              outcome === 'success' ? resolve(serverSettings()) : reject(new Error('discarded'));
          }),
        )
        .mockReturnValueOnce(new Promise((resolve) => (finishLatest = resolve)));
      const read = async () => {
        await store.fetch();
        return store.settings.brand.name;
      };
      const readers = [read(), read()];
      const refresh = store.fetch(true);
      finishFirst();
      await new Promise((resolve) => setTimeout(resolve, 0));
      finishLatest(serverSettings({ brand: { name: 'Актуальный салон', tagline: '' } }));
      await refresh;
      expect(await Promise.all(readers)).toEqual(['Актуальный салон', 'Актуальный салон']);
      expect(store.error).toBeNull();
      expect(mockedApi).toHaveBeenCalledTimes(2);
    },
  );

  it('re-fetches when force=true is passed', async () => {
    mockedApi.mockResolvedValue({
      ...emptyServerSettings({ accentColor: '#000000' }),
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
