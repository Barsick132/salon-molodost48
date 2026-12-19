import { mount, flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { afterEach, expect, it, vi } from 'vitest';
import { createPinia } from 'pinia';
import { makeTestSiteSettings } from '@/__tests__/fixtures/site-settings';
import PublicLayout from '@/layouts/PublicLayout.vue';
import ContactsPage from '@/pages/public/ContactsPage.vue';
import HomePage from '@/pages/public/HomePage.vue';
import ServicesPage from '@/pages/public/ServicesPage.vue';
import PromotionsPage from '@/pages/public/PromotionsPage.vue';
import { api } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { choiceKey } from '@/utils/measurement';
import type { Measurement } from '@/types/analytics';

const offerId = '3aca6c65-0515-4357-bc50-bf4b334f78ce';
vi.mock('@/api/client', () => ({
  api: vi.fn(async () => ({
    options: { title: 'Акции' },
    items: [{ id: offerId, title: 'Тестовая акция' }],
  })),
}));

async function visit(excluded = false, googleAnalyticsId?: string, initial = '/contacts') {
  const events: Measurement[] = [];
  vi.spyOn(window, 'fetch').mockImplementation(async (resource, options) => {
    if (resource === '/api/measure') events.push(JSON.parse(String(options?.body)));
    return new Response();
  });
  const pinia = createPinia();
  const settings = makeTestSiteSettings();
  settings.analyticsExcluded = excluded;
  settings.googleAnalyticsId = googleAnalyticsId;
  settings.map.hidden = true;
  settings.cta.url = 'https://booking.example/salon';
  useSiteStore(pinia).settings = settings;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', component: HomePage, name: 'home' },
      { path: '/contacts', component: ContactsPage, name: 'contacts' },
      { path: '/promotions/:id?', component: PromotionsPage, name: 'promotions' },
      { path: '/services', component: ServicesPage, name: 'services' },
    ],
  });
  await router.push(initial);
  const page = mount(PublicLayout, { global: { plugins: [pinia, router] } });
  await flushPromises();
  return { page, router, events };
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it('uses the public consent controls, distinguishing page views, clicks and visits to missing offers', async () => {
  const { page, events, router } = await visit();
  try {
    await page.get('header .burger').trigger('click');
    expect(events).toHaveLength(0);
    await page.get('aside .actions button:last-child').trigger('click');
    expect(events.map((e) => e.page)).toEqual(['contacts']);
    await router.push('/contacts?private=value#form');
    await router.push('/promotions');
    await flushPromises();
    await page.get('a.offer').trigger('click');
    await flushPromises();
    const booking = page.get('.promotion .site-action');
    booking.element.addEventListener('click', (event) => event.preventDefault());
    await booking.trigger('click');
    await router.push('/promotions/missing');
    await page.get('header .burger').trigger('click');
    expect(events.map((e) => [e.page, e.action, e.target])).toEqual([
      ['contacts', 'view', undefined],
      ['promotions', 'view', undefined],
      ['promotions', 'promotion', offerId],
      ['promotion', 'view', offerId],
      ['promotion', 'book', offerId],
    ]);
    await router.push('/contacts');
    await page.get('footer .preferences').trigger('click');
    await flushPromises();
    await page
      .get('dialog[aria-label="Настройки аналитики"] .actions button:first-child')
      .trigger('click');
    await router.push('/promotions');
    await flushPromises();
    expect(localStorage.getItem(choiceKey)).toBe('deny');
    expect(events).toHaveLength(6);
  } finally {
    page.unmount();
  }
});

it.each([
  ['/', 'home', '/blocks'],
  ['/services', 'services', '/services'],
] as const)(
  'counts early header clicks on %s only after consent, with exactly one view',
  async (url, name, endpoint) => {
    let finish!: (data: unknown) => void;
    const delayed = new Promise((resolve) => {
      finish = resolve;
    });
    vi.mocked(api).mockImplementation(async (path) =>
      path === endpoint ? delayed : { categories: [] },
    );
    const { page, events } = await visit(false, undefined, url);
    try {
      const booking = page.get('header .toolbar-cta');
      booking.element.addEventListener('click', (event) => event.preventDefault());
      await booking.trigger('click');
      await page.get('aside .actions button:last-child').trigger('click');
      expect(events).toHaveLength(0);
      await booking.trigger('click');
      expect(events.map((e) => [e.page, e.action, e.area])).toEqual([
        [name, 'view', 'content'],
        [name, 'book', 'header'],
      ]);
      document.dispatchEvent(new Event('visibilitychange'));
      finish(name === 'home' ? { blocks: [] } : { categories: [] });
      await flushPromises();
      await booking.trigger('click');
      expect(events.map((e) => e.action)).toEqual(['view', 'book', 'book']);
    } finally {
      page.unmount();
    }
  },
);

it('keeps the public site inert for a signed-in owner even after earlier visitor consent', async () => {
  localStorage.setItem(choiceKey, 'allow:G-ABC1234567');
  const { page, events } = await visit(true, 'G-ABC1234567');
  expect(page.find('aside').exists()).toBe(false);
  expect(page.find('.preferences').exists()).toBe(false);
  await page.get('header .burger').trigger('click');
  page.unmount();
  expect(events).toHaveLength(0);
});

it('explains Google sharing and stops both counters after withdrawal from another tab', async () => {
  const id = 'G-ABC1234567';
  const append = document.head.appendChild.bind(document.head);
  vi.spyOn(document.head, 'appendChild').mockImplementation((node) => {
    if (node instanceof HTMLScriptElement && node.src.includes('googletagmanager.com')) {
      queueMicrotask(() => node.dispatchEvent(new Event('load')));
      return node;
    }
    return append(node);
  });
  localStorage.setItem(choiceKey, 'allow');
  const { page, events } = await visit(false, id);
  try {
    expect(page.get('aside').text()).toContain('Google Analytics');
    expect(events).toHaveLength(0);
    const inputs = page.findAll<HTMLInputElement>('aside input[type=checkbox]');
    expect(inputs.map((box) => box.element.checked)).toEqual([false, false]);
    await inputs[0]!.setValue(true);
    await page.get('aside .actions button:last-child').trigger('click');
    await flushPromises();
    expect(events).toHaveLength(1);
    expect(Reflect.get(window, 'gtag')).toBeUndefined();
    await page.get('footer .preferences').trigger('click');
    await flushPromises();
    const preferences = page.findAll<HTMLInputElement>('dialog input[type=checkbox]');
    expect(preferences.map((box) => box.element.checked)).toEqual([true, false]);
    await preferences[1]!.setValue(true);
    expect(Reflect.get(window, 'gtag')).toBeUndefined();
    await page
      .get('dialog[aria-label="Настройки аналитики"] .actions button:last-child')
      .trigger('click');
    await flushPromises();
    expect(events).toHaveLength(1);
    expect(localStorage.getItem(choiceKey)).toBe('v2:both:' + id);
    expect(Reflect.get(window, 'ga-disable-' + id)).toBe(false);
    localStorage.setItem(choiceKey, 'deny');
    window.dispatchEvent(new StorageEvent('storage', { key: choiceKey, newValue: 'deny' }));
    expect(Reflect.get(window, 'ga-disable-' + id)).toBe(true);
    await page.get('header .burger').trigger('click');
    expect(events).toHaveLength(1);
  } finally {
    page.unmount();
    for (const key of ['gtag', 'dataLayer', 'ga-disable-' + id])
      Reflect.deleteProperty(window, key);
  }
});

it('keeps the Sites consent preview in memory without loading GA or sending visits', async () => {
  const marker = document.createElement('meta');
  marker.name = 'robots';
  marker.setAttribute('data-sites-staging', '');
  document.head.append(marker);
  const before = localStorage.getItem(choiceKey);
  const { page, events } = await visit(true, undefined, '/contacts?preview=analytics');
  try {
    expect(page.text()).toContain('Предпросмотр');
    expect(page.find('header + main').exists()).toBe(true);
    expect(page.get('footer + aside').text()).toContain('Предпросмотр');
    const toggles = page.findAll('aside input[type="checkbox"]');
    expect(toggles).toHaveLength(2);
    for (const field of toggles) await field.setValue(true);
    await page.get('aside .actions button:last-child').trigger('click');
    expect(page.find('aside').exists()).toBe(false);
    expect(page.text()).not.toContain('Предпросмотр');
    await page.get('header .burger').trigger('click');
    await page.get('footer .preferences').trigger('click');
    await flushPromises();
    expect(page.findAll('dialog[aria-label="Настройки аналитики"] input:checked')).toHaveLength(2);
    expect(events).toHaveLength(0);
    expect(document.querySelector('script[src*="googletagmanager"]')).toBeNull();
    expect(localStorage.getItem(choiceKey)).toBe(before);
  } finally {
    page.unmount();
    marker.remove();
  }
});

it('ignores the Sites consent preview query without the server marker', async () => {
  const { page } = await visit(true, undefined, '/contacts?preview=analytics');
  try {
    expect(page.text()).not.toContain('Предпросмотр');
    expect(page.find('aside').exists()).toBe(false);
    expect(page.find('.preferences').exists()).toBe(false);
  } finally {
    page.unmount();
  }
});
