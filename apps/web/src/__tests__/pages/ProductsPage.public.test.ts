import { beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { ProductDetails, type Product } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import ProductsPage from '@/pages/public/ProductsPage.vue';
import ProductsDisplay from '@/components/public/ProductsDisplay.vue';
import SiteHeader from '@/components/public/SiteHeader.vue';
import ProductDetailsView from '@/components/public/ProductDetailsView.vue';
import { useSiteStore } from '@/stores/site';

vi.mock('@/api/client', async (load) => ({
  ...(await load<typeof import('@/api/client')>()),
  api: vi.fn(),
}));

const mocked = vi.mocked(api);
const base = ProductDetails.parse({
  title: 'Масло',
  description: 'Для блеска',
  price: 1500,
  imageUrl: '/api/products/images/cd179b7b-e10d-4f2b-a15c-1797c44665c3.jpg',
  alt: 'Масло во флаконе',
  volume: '50 мл',
});
const demo = { ...base, id: 'sample', demo: true, serviceCategoryId: 'hair' };
const live = { ...base, id: 'live', title: 'Крем', brand: 'Шёлк' };
const list = (...items: Product[]) => ({
  options: { title: 'Уход', description: 'Выбор мастера' },
  items,
});
function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/products/:id?', name: 'products', component: ProductsPage },
      { path: '/:catchAll(.*)*', component: { template: '<div />' } },
    ],
  });
}

async function show(path: string) {
  const router = makeRouter();
  await router.push('/products' + path);
  const wrapper = mount(ProductsPage, { global: { plugins: [router] } });
  await flushPromises();
  return { wrapper, router };
}

describe('public products', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mocked.mockReset();
  });

  it('highlights the products link on item pages and hides it in both menus on disable', async () => {
    const site = useSiteStore();
    site.settings.products = { title: 'Уход' };
    site.settings.promotions = { title: 'Акции' };
    site.settings.vacancies = { title: 'Вакансии' };
    site.settings.gallery = { title: 'Наши работы', inNav: true };
    const router = makeRouter();
    await router.push('/products/sample');
    const header = mount(SiteHeader, { global: { plugins: [router] } });
    expect(header.classes()).toContain('product-open');
    expect(header.findAll('.nav-desktop a')).toHaveLength(7);
    await header.get('.burger').trigger('click');
    const links = () => header.findAll('nav a[href="/products"]');
    expect(links().map((link) => link.text())).toEqual(['Уход', 'Уход']);
    site.settings.products = null;
    await flushPromises();
    expect(links()).toHaveLength(0);
    header.unmount();
  });

  it('shows the demo label, service link and no sales action on a sample', async () => {
    const site = useSiteStore();
    site.settings.contact.phones = ['8 904 200-00-00'];
    mocked.mockResolvedValueOnce(list(demo)).mockResolvedValueOnce({
      categories: [{ id: 'hair', slug: 'styling', name: 'Волосы', services: [{}] }],
    });
    const { wrapper } = await show('/sample');
    expect(wrapper.get('h1').text()).toBe(demo.title);
    expect(wrapper.get('img').attributes('alt')).toBe(base.alt);
    expect(wrapper.text()).toContain('Демо');
    expect(wrapper.text()).toContain('В продаже его нет');
    expect(wrapper.find('a.site-action').exists()).toBe(false);
    expect(wrapper.get('.related').attributes('href')).toBe('/services#cat-styling');
    site.settings.pages.servicesEnabled = false;
    await flushPromises();
    expect(wrapper.find('.related').exists()).toBe(false);
    wrapper.unmount();
  });

  it('does not expose an empty category, and uses the phone or the contacts fallback', async () => {
    mocked
      .mockResolvedValueOnce(list({ ...live, serviceCategoryId: 'hair' }))
      .mockResolvedValueOnce({
        categories: [{ id: 'hair', slug: 'styling', name: 'Волосы', services: [] }],
      });
    const { wrapper } = await show('/live');
    expect(wrapper.get('a.site-action').attributes('href')).toBe('/contacts');
    expect(wrapper.find('.related').exists()).toBe(false);
    useSiteStore().settings.contact.phones = ['8 904 200-00-00'];
    await flushPromises();
    expect(wrapper.get('a.site-action').attributes('href')).toBe('tel:+79042000000');
    wrapper.unmount();
  });

  it('drops a stale category request when the displayed product changes', async () => {
    let finish!: (value: unknown) => void;
    const delayed = new Promise((resolve) => {
      finish = resolve;
    });
    mocked
      .mockResolvedValueOnce(list(demo))
      .mockReturnValueOnce(delayed)
      .mockResolvedValueOnce(list(live));
    const { wrapper, router } = await show('/sample');
    const signal = mocked.mock.calls[1]![1]!.signal;
    await router.push('/products/live');
    await flushPromises();
    expect(signal?.aborted).toBe(true);
    finish({ categories: [{ id: 'hair', slug: 'styling', name: 'Волосы', services: [{}] }] });
    await flushPromises();
    expect(wrapper.get('h1').text()).toBe(live.title);
    expect(wrapper.find('.related').exists()).toBe(false);
    wrapper.unmount();
  });

  it('provides search on larger shelves and can reset an empty result', async () => {
    const other = ['a', 'b', 'c'].map((id) => ({ ...base, id }));
    mocked.mockResolvedValueOnce(list(...other, demo, live));
    const { wrapper } = await show('');
    const search = wrapper.get('input[type=search]');
    expect(wrapper.findAll('.product')).toHaveLength(5);
    await search.setValue('  шЁлк ');
    expect(wrapper.findAll('.product')).toHaveLength(1);
    expect(wrapper.get('.product').attributes('href')).toBe('/products/live');
    await search.setValue('парфюм');
    await wrapper.get('[role=status] button').trigger('click');
    expect(wrapper.findAll('.product')).toHaveLength(5);
    wrapper.unmount();
  });

  it('hides a removed item and clears the navigation link on a disabled module', async () => {
    mocked
      .mockResolvedValueOnce(list(live))
      .mockRejectedValueOnce(new ApiError(404, 'missing', ''));
    const { wrapper, router } = await show('/sample');
    expect(wrapper.text()).toContain('Страница не найдена');
    expect(useSiteStore().settings.products?.title).toBe('Уход');
    await router.push('/products');
    await flushPromises();
    expect(useSiteStore().settings.products).toBeNull();
    expect(wrapper.text()).toContain('Страница не найдена');
    wrapper.unmount();
  });

  it('uses protected images only inside admin previews and preserves local drafts', async () => {
    const home = mount(ProductsDisplay, {
      props: { items: [demo], home: true, preview: true },
      global: { plugins: [makeRouter()] },
    });
    expect(home.get('h3').text()).toBe(demo.title);
    expect(home.get('img').attributes('src')).toContain('/api/admin/products/images/');
    home.unmount();
    const detail = mount(ProductDetailsView, {
      global: { plugins: [makeRouter()] },
      props: { item: { ...base, price: 0, imageUrl: 'blob:upload' }, preview: true },
    });
    expect(detail.get('img').attributes('src')).toBe('blob:upload');
    expect(detail.text()).not.toContain(' ₽');
    expect(detail.find('a').exists()).toBe(false);
    detail.unmount();
  });
});
