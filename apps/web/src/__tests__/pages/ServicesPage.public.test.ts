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
import { makeEmptyTestSiteSettings } from '../fixtures/site-settings';
import { initialPageKey } from '@/utils/initialPage';

const mockedApi = vi.mocked(api);

async function mountServicesPage(opts: {
  servicesEnabled: boolean;
  path?: string;
  initial?: unknown[];
}) {
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/services/:slug([a-z0-9-]+)?', name: 'services', component: ServicesPage },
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
  const partial = makeEmptyTestSiteSettings();
  partial.cta.label = 'L';
  partial.cta.url = 'U';
  partial.pages.servicesEnabled = opts.servicesEnabled;
  site.settings = partial as SiteSettings;

  // Now mount and navigate.
  if (opts.path) await router.push(opts.path);
  const w = mount(ServicesPage, {
    global: {
      plugins: [router],
      provide: { [initialPageKey]: () => ({ categories: opts.initial }) },
    },
  });
  if (!opts.path) await router.push({ name: 'services' });
  await flushPromises();
  return Object.assign(w, { __replace: replaceSpy, router });
}

describe('web/pages/public/ServicesPage \u2014 module gate', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('redirects to not-found immediately when servicesEnabled=false (no API call)', async () => {
    const w = await mountServicesPage({ servicesEnabled: false });
    const replace = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(replace).toHaveBeenCalledWith({ name: 'not-found', params: { catchAll: ['services'] } });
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

  it('tracks only rendered categories across searches and disconnects on unmount', async () => {
    const observed = new Set<Element>();
    let intersect: (target: Element) => void;
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        constructor(callback: (entries: Partial<IntersectionObserverEntry>[]) => void) {
          intersect = (target) => callback([{ target, isIntersecting: true }]);
        }
        observe(target: Element) {
          observed.add(target);
        }
        disconnect() {
          observed.clear();
        }
        takeRecords() {
          return [];
        }
      },
    );
    mockedApi.mockResolvedValueOnce({
      categories: [
        { slug: 'hair', name: 'Стрижки', services: [{ id: '1', name: 'Каре' }] },
        { slug: 'nails', name: 'Маникюр', services: [{ id: '2', name: 'Гель' }] },
      ],
    });
    const w = await mountServicesPage({ servicesEnabled: true });
    const hair = w.get('#cat-hair').element;
    const nails = w.get('#cat-nails').element;
    expect(observed.size).toBe(2);
    expect(observed.has(nails)).toBe(true);
    intersect!(nails);
    await w.vm.$nextTick();
    expect(w.get('.tab--active').text()).toContain('Маникюр');

    await w.get('.search-input').setValue('каре');
    expect(observed.size).toBe(1);
    expect(observed.has(hair)).toBe(true);
    expect(w.get('.tab--active').text()).toContain('Стрижки');

    await w.get('.search-clear').trigger('click');
    expect(observed.has(w.get('#cat-nails').element)).toBe(true);
    w.unmount();
    expect(observed.size).toBe(0);
  });

  it('shows just the requested category from the initial document, keeping the full catalogue available', async () => {
    const initial = [
      { id: 'hair', slug: 'hair', name: 'Стрижки', services: [{ id: '1', name: 'Каре' }] },
      {
        id: 'nails',
        slug: 'nails',
        name: 'Маникюр',
        description: 'Описание мастера',
        imageUrl: '/images/nails.webp',
        services: [{ id: '2', name: 'Гель', durationMinutes: 45, priceFrom: 950 }],
      },
    ];
    const w = await mountServicesPage({ servicesEnabled: true, path: '/services/nails', initial });
    expect(w.findAll('h1')).toHaveLength(1);
    expect(w.get('h1').text()).toContain('Маникюр');
    expect(w.get('.category-art img').attributes('src')).toBe('/images/nails.webp');
    expect(w.get('.category-desc').text()).toContain('Описание мастера');
    expect(w.text()).toContain('45 мин');
    expect(w.text()).toContain('950 ₽');
    expect(w.text()).not.toContain('Каре');
    expect(w.find('.search-input').exists()).toBe(false);
    expect(w.get('a[href="/services"]').text()).toBe('Все услуги');
    await w.get('a[href="/services"]').trigger('click');
    await flushPromises();
    expect(w.findAll('.service-row')).toHaveLength(2);
    await w.get('.search-input').setValue('гель');
    await w.get('h2 a[href="/services/nails"]').trigger('click');
    await flushPromises();
    expect(w.router.currentRoute.value.path).toBe('/services/nails');
    await w.router.push('/services/hair');
    expect(w.get('.service-row__name').text()).toBe('Каре');
    await w.router.push('/services');
    expect(w.findAll('.service-row')).toHaveLength(2);
    expect(mockedApi).not.toHaveBeenCalled();
    w.unmount();
  });

  it('shows a local 404 when the module is disabled for a category link', async () => {
    const path = '/services/nails';
    const w = await mountServicesPage({ servicesEnabled: false, path });
    expect(w.get('.nf__code').text()).toBe('404');
    expect(w.router.currentRoute.value.path).toBe(path);
    expect(mockedApi).not.toHaveBeenCalled();
    w.unmount();
  });

  it('keeps an unknown category URL on a 404 and never displays other services', async () => {
    mockedApi.mockResolvedValueOnce({
      categories: [
        { id: 'hair', slug: 'hair', name: 'Стрижки', services: [{ id: '1', name: 'Каре' }] },
      ],
    });
    const path = '/services/deleted-category';
    const w = await mountServicesPage({ servicesEnabled: true, path });
    expect(w.get('.nf__code').text()).toBe('404');
    expect(w.router.currentRoute.value.path).toBe(path);
    expect(w.find('.services-page').exists()).toBe(false);
    expect(w.__replace).not.toHaveBeenCalled();
    w.unmount();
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
    expect(replace).toHaveBeenCalledWith({ name: 'not-found', params: { catchAll: ['services'] } });
  });
});
