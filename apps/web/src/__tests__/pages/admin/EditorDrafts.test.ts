import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { GalleryBlock, GalleryOptions, WorkDetails, type Work } from '@molodost/shared';
import { api } from '@/api/client';
import BlocksPage from '@/pages/admin/BlocksPage.vue';
import SettingsPage from '@/pages/admin/SettingsPage.vue';
import { useSiteStore } from '@/stores/site';
import { makeTestSiteSettings } from '../../fixtures/site-settings';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  api: vi.fn(),
}));
const mockApi = vi.mocked(api);
enableAutoUnmount(afterEach);
beforeEach(() => {
  setActivePinia(createPinia());
  mockApi.mockReset();
});

it('does not turn the defaults into an editable brand while a forced refresh is pending', async () => {
  let obsolete!: (data: unknown) => void;
  let current!: (data: unknown) => void;
  mockApi
    .mockReturnValueOnce(new Promise((resolve) => (obsolete = resolve)))
    .mockReturnValueOnce(new Promise((resolve) => (current = resolve)));
  const page = mount(SettingsPage, {
    global: { stubs: { PaletteEditor: true } },
  });
  const refresh = useSiteStore().fetch(true);
  obsolete(makeTestSiteSettings());
  await flushPromises();
  expect(page.find('.card').exists()).toBe(false);
  const settings = makeTestSiteSettings({
    brand: { name: 'Новое название', tagline: 'Слоган' },
    logoUrl: '/media/example.svg',
    seo: { title: 'Заголовок', description: 'Описание' },
  });
  current(settings);
  await refresh;
  await flushPromises();
  const brand = page.findAll('.card').find((card) => card.get('h2').text() === 'Бренд')!;
  const slogan = brand
    .findAll('label')
    .find((field) => field.text() === 'Слоган')!
    .get('input');
  expect(slogan.element.value).toBe('Слоган');
  let finish!: () => void;
  mockApi
    .mockImplementationOnce(async (_, options) => {
      expect(options?.body).toMatchObject({
        brandName: 'Новое название',
        brandTagline: 'Отправлено',
        logoUrl: '/media/example.svg',
        seoTitle: 'Заголовок',
        seoDescription: 'Описание',
      });
      await new Promise<void>((resolve) => (finish = resolve));
    })
    .mockResolvedValueOnce(settings);
  await slogan.setValue('Отправлено');
  await brand.get('.card__head button').trigger('click');
  await slogan.setValue('После отправки');
  finish();
  await flushPromises();
  expect(brand.find('.flash--ok').exists()).toBe(false);
  expect(brand.get('.flash--info').text()).toContain('новые изменения');
  expect(slogan.element.value).toBe('После отправки');
});

it('waits for gallery data and preserves the original manual selection when adding a work', async () => {
  useSiteStore().settings = makeTestSiteSettings();
  const items: Work[] = ['А', 'Б', 'В'].map((title) => ({
    ...WorkDetails.parse({ title }),
    id: crypto.randomUUID(),
    createdAt: '2026-01-01',
    publishedAt: null,
    mime: 'image/jpeg',
    thumbnail: false,
    size: 100,
  }));
  const ids = items.map((item) => item.id);
  const payload = GalleryBlock.parse({ source: 'manual', selection: ids.slice(0, 2) });
  let finish!: (data: unknown) => void;
  mockApi.mockImplementation(async (path) => {
    if (path === '/admin/blocks')
      return { blocks: [{ id: 'portfolio', type: 'gallery', payload }], revision: 3 };
    if (path === '/admin/gallery') return new Promise((resolve) => (finish = resolve));
    if (path === '/admin/promotions') return { items: [], options: {} };
    if (path === '/admin/blocks/portfolio') return { revision: 4 };
    throw new Error('Unexpected request to ' + path);
  });
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin/:view', component: BlocksPage }],
  });
  await router.push('/admin/blocks');
  const page = mount(BlocksPage, {
    attachTo: document.body,
    global: { plugins: [router], stubs: { teleport: true, PagePreview: true } },
  });
  await flushPromises();
  const edit = page.get<HTMLButtonElement>('.block-row__main');
  expect(edit.element.disabled).toBe(true);
  finish({ items, options: GalleryOptions.parse({ enabled: true }) });
  await flushPromises();
  expect(edit.element.disabled).toBe(false);
  await edit.trigger('click');
  await flushPromises();
  await page.get('.picker button[aria-label="В"]').trigger('click');
  await page.get('dialog.drawer form').trigger('submit');
  await flushPromises();
  expect(mockApi).toHaveBeenCalledWith('/admin/blocks/portfolio', {
    method: 'PATCH',
    headers: { 'If-Match': '3' },
    body: { payload: { ...payload, selection: ids, motion: true } },
  });
  expect(payload.selection).toEqual(ids.slice(0, 2));
});
