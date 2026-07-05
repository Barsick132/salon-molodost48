import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

vi.mock('../../../api/client.js', () => ({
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

import { api } from '../../../api/client.js';
import ServicesPage from '../../../pages/admin/ServicesPage.vue';
import { useSiteStore, type SiteSettings } from '../../../stores/site.js';

const mockedApi = vi.mocked(api);

function seedSite(servicesEnabled: boolean) {
  const site = useSiteStore();
  const partial: Partial<SiteSettings> = {
    loaded: true,
    brand: { name: 'Молодость', tagline: '' },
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
      servicesEnabled,
      servicesInNavEnabled: true,
      homeServicesSectionEnabled: true,
    },
    servicesSection: { subtitle: 'Услуги', title: 'Полный спектр.', description: '' },
    seo: { title: '', description: '' },
    accentColor: '#E11D48',
    logoUrl: null,
    faviconUrl: null,
  };
  site.settings = partial as SiteSettings;
}

async function mountAdminServices() {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin/services', name: 'admin-services', component: ServicesPage }],
  });
  const w = mount(ServicesPage, { global: { plugins: [router] } });
  await router.push({ name: 'admin-services' });
  await flushPromises();
  return w;
}

describe('web/pages/admin/ServicesPage \u2014 visibility card', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('renders the visibility card with three checkboxes', async () => {
    seedSite(true);
    // /api/admin/services/* returns categories + services
    mockedApi.mockImplementation(async (path: string) => {
      if (path === '/admin/services/categories') return { categories: [] };
      if (path === '/admin/services') return { services: [] };
      throw new Error('unexpected ' + path);
    });
    const w = await mountAdminServices();
    const card = w.find('[data-test="visibility-card"]');
    expect(card.exists()).toBe(true);
    expect(card.find('[data-test="toggle-services-enabled"]').exists()).toBe(true);
    expect(card.find('[data-test="toggle-services-in-nav"]').exists()).toBe(true);
    expect(card.find('[data-test="toggle-home-services-section"]').exists()).toBe(true);
  });

  it('seeds the checkboxes from SiteSettings.pages on mount', async () => {
    seedSite(false); // servicesEnabled=false in seed
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    const master = w.find<HTMLInputElement>('[data-test="toggle-services-enabled"]');
    expect(master.element.checked).toBe(false);
    // Sub-checks retain their seeded value (true) but become disabled.
    const nav = w.find<HTMLInputElement>('[data-test="toggle-services-in-nav"]');
    expect(nav.element.checked).toBe(true);
    expect(nav.element.disabled).toBe(true);
  });

  it('keeps the sub-checkboxes enabled when the master is on', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    expect(w.find<HTMLInputElement>('[data-test="toggle-services-in-nav"]').element.disabled).toBe(
      false,
    );
    expect(
      w.find<HTMLInputElement>('[data-test="toggle-home-services-section"]').element.disabled,
    ).toBe(false);
  });

  it('disables the sub-checkboxes visually when the master is off', async () => {
    seedSite(false);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    const navRow = w.find('[data-test="toggle-services-in-nav"]').element.closest('label');
    expect(navRow?.classList.contains('toggle-row--disabled')).toBe(true);
  });

  it('shows a warning panel when the master is off', async () => {
    seedSite(false);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    expect(w.find('.vis-warning').exists()).toBe(true);
    expect(w.find('.vis-warning').text()).toContain('/services');
  });

  it('hides the warning panel when the master is on', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    expect(w.find('.vis-warning').exists()).toBe(false);
  });

  it('disables the save button when nothing changed', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    const saveBtn = w.find('.visibility-card .btn--primary');
    expect(saveBtn.element.disabled).toBe(true);
  });

  it('enables the save button after the master toggle flips', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async () => ({ categories: [], services: [] }));
    const w = await mountAdminServices();
    // Click master to flip from true \u2192 false
    await w.find('[data-test="toggle-services-enabled"]').setValue(false);
    await flushPromises();
    const saveBtn = w.find('.visibility-card .btn--primary');
    expect(saveBtn.element.disabled).toBe(false);
  });

  it('PUTs the three visibility fields when Save is clicked', async () => {
    seedSite(true);
    mockedApi.mockImplementation(
      async (path: string, opts?: { method?: string; body?: unknown }) => {
        if (opts?.method === 'PUT' && path === '/admin/site/visibility') return { ok: true };
        return { categories: [], services: [] };
      },
    );
    const w = await mountAdminServices();
    const master = w.find<HTMLInputElement>('[data-test="toggle-services-enabled"]');
    const nav = w.find<HTMLInputElement>('[data-test="toggle-services-in-nav"]');
    const home = w.find<HTMLInputElement>('[data-test="toggle-home-services-section"]');
    master.element.checked = false;
    master.trigger('change');
    nav.element.checked = false;
    nav.trigger('change');
    home.element.checked = true;
    home.trigger('change');
    await flushPromises();

    await w.find('.visibility-card .btn--primary').trigger('click');
    await flushPromises();

    const putCall = mockedApi.mock.calls.find(
      ([path, opts]) =>
        opts && (opts as { method?: string }).method === 'PUT' && path === '/admin/site/visibility',
    );
    expect(putCall).toBeDefined();
    expect((putCall![1] as { body: unknown }).body).toEqual({
      servicesPageEnabled: false,
      servicesInNavEnabled: false,
      homeServicesSectionEnabled: true,
    });
  });

  it('mirrors the saved flags back into the site store so the public site picks them up', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (opts?.method === 'PUT') return { ok: true };
      return { categories: [], services: [] };
    });
    const w = await mountAdminServices();
    await w.find('[data-test="toggle-services-enabled"]').setValue(false);
    await w.find('.visibility-card .btn--primary').trigger('click');
    await flushPromises();
    const site = useSiteStore();
    expect(site.settings.pages.servicesEnabled).toBe(false);
  });

  it('shows an error flash when the PUT fails', async () => {
    seedSite(true);
    mockedApi.mockImplementation(async (path: string, opts?: { method?: string }) => {
      if (opts?.method === 'PUT') throw new Error('mock api down');
      return { categories: [], services: [] };
    });
    const w = await mountAdminServices();
    await w.find('[data-test="toggle-services-enabled"]').setValue(false);
    await w.find('.visibility-card .btn--primary').trigger('click');
    await flushPromises();
    const alert = w.find('.visibility-card .alert--error');
    expect(alert.exists()).toBe(true);
    // Non-ApiError rejections fall back to a generic message; verify the
    // alert at least shows an error indication rather than the message text.
    expect(alert.text()).toBeTruthy();
  });
});
