import { afterEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { flushPromises } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { api } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import type { SeoMetadata } from '@/types/seo';
import { installSeo } from '../seo';

vi.mock('@/api/client', () => ({ api: vi.fn() }));
const request = vi.mocked(api);
const head: SeoMetadata = {
  title: 'Контакты',
  description: 'Как нас найти',
  siteName: 'Молодость',
  canonical: 'https://example.org/contacts',
  image: 'https://example.org/logo.svg',
  robots: 'index, follow',
  structuredData: { '@type': 'BeautySalon', name: '</script><script id="unsafe">test</script>' },
  siteVerification: null,
};
let stop: (() => void) | undefined;
afterEach(() => {
  stop?.();
  vi.resetAllMocks();
  document.head.replaceChildren();
});

async function setup(staging = false) {
  setActivePinia(createPinia());
  const site = useSiteStore();
  site.settings.loaded = true;
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: {} },
      { path: '/services', name: 'services', component: {} },
      { path: '/contacts', name: 'contacts', component: {} },
      { path: '/admin', name: 'admin', component: {}, meta: { requiresAuth: true } },
    ],
  });
  document.head.innerHTML =
    '<title>Первый ответ</title><meta name="robots" content="index"><meta name="google-site-verification" content="home_only">';
  if (staging)
    document.head.innerHTML =
      '<title>Тест</title><meta name="robots" content="noindex, nofollow" data-site-noindex>';
  stop = installSeo(router);
  await router.push('/');
  return { router, site };
}

it('keeps a non-indexable site excluded while SPA metadata is pending or unavailable', async () => {
  const { router } = await setup(true);
  let finish!: (result: SeoMetadata) => void;
  request.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const robots = () => document.querySelector('meta[name=robots]')?.getAttribute('content');
  await router.push('/contacts');
  expect(robots()).toMatch(/^noindex/);
  finish({ ...head, robots: 'noindex, nofollow' });
  await flushPromises();
  expect(robots()).toMatch(/^noindex/);
  request.mockRejectedValueOnce(new Error('503'));
  await router.push('/services');
  await flushPromises();
  expect(robots()).toMatch(/^noindex/);
});

it('preserves the first document and ignores stale metadata after rapid navigation', async () => {
  const { router } = await setup();
  expect(document.title).toBe('Первый ответ');
  expect(request).not.toHaveBeenCalled();
  let finish!: (result: SeoMetadata) => void;
  request.mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  await router.push('/services?utm_campaign=test#cat');
  request.mockResolvedValueOnce(head);
  await router.push('/contacts');
  await router.push('/contacts#map');
  finish({ ...head, title: 'Прайс' });
  await flushPromises();

  expect(request).toHaveBeenCalledTimes(2);
  expect(request.mock.calls[0]?.[1]?.query).toEqual({ path: '/services' });
  expect(request.mock.calls[0]?.[1]?.signal?.aborted).toBe(true);
  expect(document.title).toBe(head.title);
  expect(document.querySelector('meta[name="google-site-verification"]')).toBeNull();
  expect(document.querySelector('link[rel="canonical"]')?.getAttribute('href')).toBe(
    head.canonical,
  );
  expect(document.querySelector('meta[property="og:image"]')?.getAttribute('content')).toBe(
    head.image,
  );
  expect(document.querySelector('#unsafe')).toBeNull();
  expect(JSON.parse(document.querySelector('#salon-schema')!.textContent!)).toEqual(
    head.structuredData,
  );
});

it('clears public tags on entering the admin and keeps owner edits local', async () => {
  const { router, site } = await setup();
  request.mockResolvedValueOnce(head);
  await router.push('/contacts');
  await flushPromises();
  expect(document.querySelector('#salon-schema')).not.toBeNull();
  await router.push('/admin');
  site.settings.seo.title = 'Изменённый заголовок';
  await flushPromises();
  expect(document.title).toBe('Изменённый заголовок');
  expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toContain(
    'noindex',
  );
  expect(
    document.querySelector('link[rel="canonical"], #salon-schema, meta[property^="og:"]'),
  ).toBeNull();
  expect(request).toHaveBeenCalledTimes(1);
});

it('retains the public address during a temporary failure and recovers on a bounded retry', async () => {
  const { router } = await setup();
  vi.useFakeTimers();
  try {
    request.mockRejectedValueOnce(new Error('503')).mockResolvedValueOnce(head);
    await router.push('/contacts');
    await flushPromises();
    expect(document.querySelector('meta[name=robots]')?.getAttribute('content')).toMatch(/^index/);
    expect(document.querySelector('link[rel=canonical]')?.getAttribute('href')).toBe(
      window.location.origin + '/contacts',
    );
    await vi.advanceTimersByTimeAsync(1000);
    expect(request).toHaveBeenCalledTimes(2);
    expect(document.title).toBe(head.title);
    request.mockRejectedValueOnce(new Error('503'));
    await router.push('/services');
    await flushPromises();
    await router.push('/admin');
    await vi.advanceTimersByTimeAsync(2000);
    expect(request).toHaveBeenCalledTimes(3);
    expect(document.querySelector('link[rel=canonical]')).toBeNull();
  } finally {
    vi.useRealTimers();
  }
});
