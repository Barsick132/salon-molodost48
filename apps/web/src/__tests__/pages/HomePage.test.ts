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
import HomePage from '../../pages/public/HomePage.vue';
import { useSiteStore, type SiteSettings } from '../../stores/site.js';
import { useBlocksStore } from '../../stores/blocks.js';

const mockedApi = vi.mocked(api);

function mountHome(
  opts: {
    blocks?: Array<Record<string, unknown>>;
    pageServicesEnabled?: boolean;
    homeServicesSectionEnabled?: boolean;
    servicesInNavEnabled?: boolean;
    ctaShowInHero?: boolean;
    ctaShowInCtaStripBlock?: boolean;
    heroWithSecondaryCta?: boolean;
    servicesResponse?: { categories: Array<Record<string, unknown>> };
  } = {},
) {
  // Boot a fresh router so HomePage's onMounted fires without navigating
  // away (vue-router warns in tests if there's no router at all).
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', name: 'home', component: { template: '<div />' } }],
  });

  // Provide an api() that returns the seeds the test asked for.
  mockedApi.mockImplementation(async (path: string) => {
    if (path === '/blocks') return { blocks: opts.blocks ?? [] };
    if (path === '/services') return opts.servicesResponse ?? { categories: [] };
    if (path === '/settings') return null;
    throw new Error('unexpected api(' + path + ')');
  });

  setActivePinia(createPinia());
  const w = mount(HomePage, { global: { plugins: [router] } });

  // Pre-seed the site store so computed values resolve.
  const site = useSiteStore();
  const partial: Partial<SiteSettings> = {
    loaded: true,
    brand: { name: 'Молодость', tagline: 'Премиум' },
    contact: {
      address: 'г. Липецк, ул. Пушкина 4',
      phones: ['+7 (904) 000-00-00'],
      servicesPhone: '',
      email: 'support@molodost48.ru',
      workingHours: { mode: 'daily', daily: { start: '10:00', end: '20:00' } },
      workingHoursDisplay: 'Ежедневно 10:00–20:00',
      socials: {},
    },
    map: { provider: 'yandex', iframeUrl: null, zoom: 15, hidden: false },
    cta: {
      label: 'Записаться онлайн',
      url: 'https://dikidi.ru/#widget=212727',
      showInToolbar: true,
      showInHero: opts.ctaShowInHero ?? true,
      showInCtaStripBlock: opts.ctaShowInCtaStripBlock ?? true,
      showInFooter: true,
    },
    pages: {
      servicesEnabled: opts.pageServicesEnabled ?? true,
      homeServicesSectionEnabled: opts.homeServicesSectionEnabled ?? true,
      servicesInNavEnabled: opts.servicesInNavEnabled ?? true,
    },
    servicesSection: {
      subtitle: 'Услуги',
      title: 'Полный спектр.',
      description: 'От стрижки до комплексного ухода — всё в одном месте.',
    },
    seo: { title: '', description: '' },
    accentColor: '#E11D48',
    logoUrl: null,
    faviconUrl: null,
  };
  site.settings = partial as SiteSettings;

  // Pre-seed blocks store so we don't wait for fetchPublic in each test.
  const blocksStore = useBlocksStore();
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  blocksStore.blocks = (opts.blocks ?? []) as any;

  return router
    .push({ name: 'home' })
    .then(() => w)
    .then((wrapped) => {
      // Wait for onMounted to settle blocksStore + loadServices
      return flushPromises().then(() => wrapped);
    });
}

describe('web/pages/public/HomePage \u2014 visibility logic (component)', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
    document.body.innerHTML = '';
  });

  it('renders a hero section from a hero block', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero').exists()).toBe(true);
  });

  it('renders the hero CTA when cta.showInHero is true', async () => {
    const w = await mountHome({
      ctaShowInHero: true,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    const cta = w.find('section.hero a.hero__cta-primary');
    expect(cta.exists()).toBe(true);
    expect(cta.attributes('href')).toBe('https://dikidi.ru/#widget=212727');
    expect(cta.text()).toBe('Записаться онлайн');
  });

  it('hides the hero CTA when cta.showInHero is false', async () => {
    const w = await mountHome({
      ctaShowInHero: false,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero a.hero__cta-primary').exists()).toBe(false);
  });

  it('renders the cta-strip section with the CTA when showInCtaStripBlock=true', async () => {
    const w = await mountHome({
      ctaShowInCtaStripBlock: true,
      blocks: [
        {
          id: 'b1',
          type: 'cta-strip',
          enabled: true,
          order: 0,
          payload: { title: 'Готовы записаться?', eyebrow: '', lead: '' },
        },
      ],
    });
    const section = w.find('section.cta-strip');
    expect(section.exists()).toBe(true);
    const cta = section.find('a.cta-strip__btn');
    expect(cta.exists()).toBe(true);
    expect(cta.text()).toContain('Записаться онлайн');
  });

  it('hides the cta-strip CTA when showInCtaStripBlock=false', async () => {
    const w = await mountHome({
      ctaShowInCtaStripBlock: false,
      blocks: [
        {
          id: 'b1',
          type: 'cta-strip',
          enabled: true,
          order: 0,
          payload: { title: 'Готовы записаться?', eyebrow: '', lead: '' },
        },
      ],
    });
    expect(w.find('section.cta-strip a.cta-strip__btn').exists()).toBe(false);
  });

  it('renders a stats section with the configured items', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'b1',
          type: 'stats',
          enabled: true,
          order: 0,
          payload: {
            items: [
              { value: '10', label: 'лет' },
              { value: '500', label: 'клиентов' },
            ],
          },
        },
      ],
    });
    expect(w.find('section.stats').exists()).toBe(true);
    expect(w.text()).toContain('10');
    expect(w.text()).toContain('лет');
    expect(w.text()).toContain('500');
    expect(w.text()).toContain('клиентов');
  });

  it('renders an advantages section with the configured items and icons', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'b1',
          type: 'advantages',
          enabled: true,
          order: 0,
          payload: {
            items: [
              { title: 'Качество', description: 'Премиум-класс', icon: 'star' },
              { title: 'Скорость', description: 'Точно в срок', icon: 'clock' },
            ],
          },
        },
      ],
    });
    const adv = w.find('section.advantages');
    expect(adv.exists()).toBe(true);
    expect(adv.text()).toContain('Качество');
    expect(adv.text()).toContain('Скорость');
    // The two <svg> icons rendered via v-html
    const svgs = adv.findAll('svg');
    expect(svgs.length).toBeGreaterThanOrEqual(2);
  });

  it('renders nothing useful when there are no blocks', async () => {
    const w = await mountHome({ blocks: [] });
    const sections = w.findAll('section');
    // Only the services section is conditionally rendered when blocks empty
    // (it lives at the same nesting level); with servicesEnabled=true and
    // blocks=[], servicesInsertAfter is -1, but the template's v-if guards
    // so still no sections.
    // The services block is not shown when servicesInsertAfter === -1 either.
    expect(sections.length).toBe(0);
  });

  it('renders the services preview when pages.servicesEnabled AND homeServicesSectionEnabled', async () => {
    const w = await mountHome({
      pageServicesEnabled: true,
      homeServicesSectionEnabled: true,
      blocks: [
        {
          id: 'a',
          type: 'stats',
          enabled: true,
          order: 0,
          payload: { items: [{ value: '1', label: 'x' }] },
        },
      ],
      servicesResponse: {
        categories: [
          {
            id: 'c1',
            name: 'Стрижки',
            slug: 'strizhki',
            icon: 'scissors',
            services: [
              {
                id: 's1',
                name: 'Женская стрижка',
                priceFrom: 1500,
                priceTo: null,
                durationMinutes: 60,
                isPopular: true,
              },
            ],
          },
          {
            id: 'c2',
            name: 'Маникюр',
            slug: 'manikyur',
            icon: 'sparkles',
            services: [
              {
                id: 's2',
                name: 'Классический',
                priceFrom: 800,
                priceTo: null,
                durationMinutes: 45,
                isPopular: false,
              },
            ],
          },
        ],
      },
    });
    const services = w.find('section.services');
    expect(services.exists()).toBe(true);
    expect(services.text()).toContain('Стрижки');
    expect(services.text()).toContain('Маникюр');
    const servicesText = services.text().replaceAll('\u00a0', ' ');
    expect(servicesText).toContain('от 1 500');
  });

  it('hides the services preview when homeServicesSectionEnabled is false', async () => {
    const w = await mountHome({
      pageServicesEnabled: true,
      homeServicesSectionEnabled: false,
      blocks: [
        {
          id: 'a',
          type: 'stats',
          enabled: true,
          order: 0,
          payload: { items: [{ value: '1', label: 'x' }] },
        },
      ],
    });
    expect(w.find('section.services').exists()).toBe(false);
  });

  it('hides the services preview when servicesEnabled is false', async () => {
    const w = await mountHome({
      pageServicesEnabled: false,
      homeServicesSectionEnabled: true,
      blocks: [
        {
          id: 'a',
          type: 'stats',
          enabled: true,
          order: 0,
          payload: { items: [{ value: '1', label: 'x' }] },
        },
      ],
    });
    expect(w.find('section.services').exists()).toBe(false);
  });

  it('hides the services preview entirely when settings are still loading', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'a',
          type: 'stats',
          enabled: true,
          order: 0,
          payload: { items: [{ value: '1', label: 'x' }] },
        },
      ],
    });
    // Reset the loaded flag so the v-if chain guards.
    const site = useSiteStore();
    site.settings.loaded = false;
    await flushPromises();
    expect(w.find('section.services').exists()).toBe(false);
  });

  it('shows the secondary CTA from the hero payload when present', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Наши мастера',
            secondaryCtaHref: '/masters',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    const secondary = w.find('section.hero a.hero__cta-secondary');
    expect(secondary.exists()).toBe(true);
    expect(secondary.text()).toContain('Наши мастера');
    expect(secondary.attributes('href')).toBe('/masters');
  });

  it('falls back to the central CTA URL when the hero secondary CTA href is "#"', async () => {
    const w = await mountHome({
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Book',
            secondaryCtaHref: '#',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    const secondary = w.find('section.hero a.hero__cta-secondary');
    expect(secondary.exists()).toBe(true);
    expect(secondary.attributes('href')).toBe('https://dikidi.ru/#widget=212727');
  });

  it('hides the hero secondary CTA when it points to /services and servicesEnabled is false', async () => {
    const w = await mountHome({
      pageServicesEnabled: false,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Услуги и цены',
            secondaryCtaHref: '/services',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero a.hero__cta-secondary').exists()).toBe(false);
  });

  it('keeps the hero secondary CTA visible when it points to /services and servicesEnabled is true', async () => {
    const w = await mountHome({
      pageServicesEnabled: true,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Услуги и цены',
            secondaryCtaHref: '/services',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero a.hero__cta-secondary').exists()).toBe(true);
  });

  it('hides the hero secondary CTA when it points to /services/<slug> and servicesEnabled is false', async () => {
    const w = await mountHome({
      pageServicesEnabled: false,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Стрижки',
            secondaryCtaHref: '/services/strizhki',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero a.hero__cta-secondary').exists()).toBe(false);
  });

  it('keeps the hero secondary CTA visible when it points to /contacts (not affected by servicesEnabled)', async () => {
    const w = await mountHome({
      pageServicesEnabled: false,
      blocks: [
        {
          id: 'b1',
          type: 'hero',
          enabled: true,
          order: 0,
          payload: {
            title: 'Hi',
            eyebrow: '',
            titleBefore: '',
            titleAccent: '',
            secondaryCtaLabel: 'Контакты',
            secondaryCtaHref: '/contacts',
            showOverlay: true,
            textAlign: 'center',
            textAlignHorizontal: 'center',
            showScrollCue: true,
          },
        },
      ],
    });
    expect(w.find('section.hero a.hero__cta-secondary').exists()).toBe(true);
  });
});
