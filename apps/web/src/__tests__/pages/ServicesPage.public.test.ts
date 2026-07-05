import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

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
import ServicesPage from '../../pages/public/ServicesPage.vue';
import { useSiteStore, type SiteSettings } from '../../stores/site.js';

const mockedApi = vi.mocked(api);

async function mountServicesPage(opts: { servicesEnabled: boolean }) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/services', name: 'services', component: ServicesPage },
      {
        path: '/:catchAll(.*)*',
        name: 'not-found',
        component: { template: '<div class="nf-stub">NotFound</div>' },
      },
    ],
  });
  const replaceSpy = vi.spyOn(router, 'replace');

  // Seed the site store BEFORE mounting so onMounted sees the
  // servicesEnabled flag right away. The watchEffect inside the page
  // would otherwise fire after mount, calling router.replace — but
  // since `await router.push({ name: 'services' })` is queued and runs
  // in the same microtask as onMounted, the order matters.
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
      servicesEnabled: opts.servicesEnabled,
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

  // Now mount and navigate.
  const w = mount(ServicesPage, { global: { plugins: [router] } });
  await router.push({ name: 'services' });
  await flushPromises();
  return Object.assign(w, { __replace: replaceSpy });
}

describe('web/pages/public/ServicesPage \u2014 module gate', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('redirects to not-found immediately when servicesEnabled=false (no API call)', async () => {
    const w = await mountServicesPage({ servicesEnabled: false });
    const replace = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(replace).toHaveBeenCalledWith({ name: 'not-found' });
    // We should NOT have hit the API \u2014 the redirect wins.
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it('fetches /api/services when servicesEnabled=true', async () => {
    mockedApi.mockResolvedValueOnce({ categories: [] });
    const w = await mountServicesPage({ servicesEnabled: true });
    expect(mockedApi).toHaveBeenCalledWith('/services');
    const replace = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(replace).not.toHaveBeenCalled();
  });

  it('renders the page when servicesEnabled=true and we have categories', async () => {
    mockedApi.mockResolvedValueOnce({
      categories: [
        {
          id: 'c1',
          name: '\u0421\u0442\u0440\u0438\u0436\u043a\u0438',
          slug: 'strizhki',
          icon: '',
          description: '',
          order: 0,
          isActive: true,
          services: [
            {
              id: 's1',
              name: 'S1',
              description: '',
              priceFrom: 1500,
              priceTo: null,
              durationMinutes: 60,
              isPopular: false,
              isActive: true,
              order: 0,
              categoryId: 'c1',
            },
          ],
        },
      ],
    });
    const w = await mountServicesPage({ servicesEnabled: true });
    await flushPromises();
    expect(w.text()).toContain('\u0421\u0442\u0440\u0438\u0436\u043a\u0438');
  });

  it('redirects reactively if servicesEnabled flips to false at runtime', async () => {
    mockedApi.mockResolvedValueOnce({ categories: [] });
    const w = await mountServicesPage({ servicesEnabled: true });
    expect(mockedApi).toHaveBeenCalled();

    // Now flip the flag \u2014 the watcher inside ServicesPage should fire.
    const site = useSiteStore();
    site.settings.pages.servicesEnabled = false;
    await flushPromises();

    const replace = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(replace).toHaveBeenCalledWith({ name: 'not-found' });
  });
});
