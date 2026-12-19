import { expect, it } from 'vitest';
import { createMemoryHistory, createRouter } from 'vue-router';
import { makeTestSiteSettings } from '../../__tests__/fixtures/site-settings';
import { availableLink, canonicalPath, publicNavigation } from '../publicRoutes';
import { adminReturnPath } from '../adminReturnPath';

it('checks the same module flags for buttons and navigation without hiding a direct-only gallery', () => {
  const settings = makeTestSiteSettings({
    gallery: { title: 'Работы', inNav: false },
    promotions: null,
    vacancies: null,
  });
  const origin = 'https://example.org';
  const allowed = (path: string) => availableLink(path, settings, origin);
  for (const url of [
    '/Vacancies/',
    '/promotions?from=home',
    '/promotions/offer',
    '/products',
    origin + '/vacancies#more',
  ])
    expect(allowed(url)).toBe(false);
  for (const url of [
    '/gallery',
    'tel:+7000',
    'mailto:test@example.org',
    'https://dikidi.ru/#widget=123',
    '#section',
  ])
    expect(allowed(url)).toBe(true);
  expect(publicNavigation(settings).map((x) => x.to)).not.toContain('/gallery');
  settings.products = { title: 'Домашний уход' };
  expect(allowed('/products/item')).toBe(true);
  expect(publicNavigation(settings)).toContainEqual({ to: '/products', label: 'Домашний уход' });
  expect(canonicalPath('/Products/')).toBe('/products');
  settings.promotions = { title: 'Акции' };
  expect(allowed('/promotions/')).toBe(true);
  expect(publicNavigation(settings).map((x) => x.to)).toContain('/promotions');
  expect(canonicalPath('/Services/')).toBe('/services');
  expect(canonicalPath('/media/Title.svg')).toBe('/media/Title.svg');
});

it('keeps only recognized internal authenticated destinations and editor parameters', () => {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      ...['analytics', 'vacancies', 'promotions', 'products', 'blocks'].map((key) => ({
        path: '/admin/' + key,
        name: 'admin-' + key,
        component: {},
        meta: { requiresAuth: true },
      })),
      { path: '/admin/login', component: {} },
      { path: '/:pathMatch(.*)*', component: {} },
    ],
  });
  for (const url of [
    '/admin/analytics',
    '/admin/blocks?edit=promotions',
    '/admin/promotions',
    '/admin/products',
    '/admin/blocks?edit=products',
    '/admin/vacancies',
    '/admin/blocks?focus=catalogue',
  ])
    expect(adminReturnPath(router, url)).toBe(url);
  for (const url of [
    '/admin/login',
    '/admin/unknown',
    '//example.com',
    'https://example.org/admin/blocks',
    '/admin/../contacts',
    null,
  ])
    expect(adminReturnPath(router, url)).toBe('/admin');
  expect(adminReturnPath(router, '/admin/blocks?add=gallery&redirect=foo')).toBe(
    '/admin/blocks?add=gallery',
  );
});
