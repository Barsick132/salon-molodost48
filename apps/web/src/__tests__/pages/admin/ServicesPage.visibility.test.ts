import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter } from 'vue-router';
import { api, ApiError } from '@/api/client';
import ServicesPage from '@/pages/admin/ServicesPage.vue';
import { useSiteStore } from '@/stores/site';
import { makeTestSiteSettings } from '../../fixtures/site-settings';

vi.mock('@/api/client', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/api/client')>()),
  api: vi.fn(),
}));

enableAutoUnmount(afterEach);
const mockedApi = vi.mocked(api);
const visibility = '/admin/site/visibility';
const moduleSwitch = 'button[role="switch"][aria-label="Включить модуль"]';
const priceLink = 'a[href="/services"]';

async function mountAdminServices(enabled = true, showOnHome = true) {
  const site = useSiteStore();
  site.settings = makeTestSiteSettings();
  site.settings.pages.servicesEnabled = enabled;
  site.settings.pages.homeServicesSectionEnabled = showOnHome;

  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/admin/services', component: ServicesPage },
      { path: '/admin/blocks', component: {} },
      { path: '/services', component: {} },
    ],
  });
  await router.push('/admin/services');
  const page = mount(ServicesPage, { attachTo: document.body, global: { plugins: [router] } });
  await flushPromises();
  mockedApi.mockClear();

  const button = (text: string) => {
    const action = page.findAll('button').find((b) => b.text() === text);
    if (!action) throw new Error('Missing button: ' + text);
    return action;
  };
  async function openSettings() {
    await button('Настроить модуль').trigger('click');
    await flushPromises();
    const form = page.get('dialog[open]');
    const label = form.findAll('label').find((el) => el.text() === 'Заголовок');
    if (!label) throw new Error('Missing title field');
    return label.get('input');
  }
  return { page, site, button, openSettings };
}

describe('admin services module', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset().mockImplementation(async (path) => {
      if (path === '/admin/services/categories') return { categories: [] };
      if (path === '/admin/services') return { services: [] };
      if (path === visibility) return { ok: true };
      throw new Error('Unexpected request to ' + path);
    });
  });

  it.each([true, false])(
    'reflects the saved module state (%s) and links to the builder',
    async (enabled) => {
      const { page, button } = await mountAdminServices(enabled);
      expect(page.get(moduleSwitch).attributes('aria-checked')).toBe(String(enabled));
      expect(page.find(priceLink).exists()).toBe(enabled);
      if (enabled) expect(page.get(priceLink).text()).toBe('Открыть прайс');
      expect(page.get('a[href="/admin/blocks?focus=catalogue"]').text()).toBe('Блок на главной');
      expect(page.find('[data-test="visibility-card"]').exists()).toBe(false);
      expect(page.find('[data-test="toggle-services-in-nav"]').exists()).toBe(false);
      expect(page.find('[data-test="toggle-home-services-section"]').exists()).toBe(false);
      expect(button('Категории').element.disabled).toBe(false);
    },
  );

  it.each([true, false])(
    'saves only the module flag and preserves the home setting (%s)',
    async (showOnHome) => {
      const { page, site } = await mountAdminServices(true, showOnHome);
      for (const enabled of [false, true]) {
        await page.get(moduleSwitch).trigger('click');
        await flushPromises();
        expect(mockedApi).toHaveBeenLastCalledWith(visibility, {
          method: 'PUT',
          body: { servicesPageEnabled: enabled },
        });
        expect(site.settings.pages.servicesEnabled).toBe(enabled);
        expect(site.settings.pages.homeServicesSectionEnabled).toBe(showOnHome);
        expect(page.get(moduleSwitch).attributes('aria-checked')).toBe(String(enabled));
        expect(page.find(priceLink).exists()).toBe(enabled);
      }
      expect(mockedApi).toHaveBeenCalledTimes(2);
    },
  );

  it('ignores double clicks and waits for a successful response before changing visibility', async () => {
    const { page, site } = await mountAdminServices();
    let finish!: () => void;
    mockedApi.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const toggle = page.get<HTMLButtonElement>(moduleSwitch).element;
    toggle.click();
    toggle.click();
    await flushPromises();
    expect(toggle.disabled).toBe(true);
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(site.settings.pages.servicesEnabled).toBe(true);
    expect(page.find(priceLink).exists()).toBe(true);
    finish();
    await flushPromises();
    expect(toggle.disabled).toBe(false);
    expect(site.settings.pages.servicesEnabled).toBe(false);
    expect(page.find(priceLink).exists()).toBe(false);
  });

  it('keeps the previous state after a failed save and allows a retry', async () => {
    const { page, site } = await mountAdminServices(false);
    mockedApi.mockRejectedValueOnce(new ApiError(409, 'conflict', 'Обновите данные'));
    await page.get(moduleSwitch).trigger('click');
    await flushPromises();
    expect(page.get('[role="alert"]').text()).toContain('Обновите данные');
    expect(site.settings.pages.servicesEnabled).toBe(false);
    expect(page.get(moduleSwitch).attributes('aria-checked')).toBe('false');
    expect(page.find(priceLink).exists()).toBe(false);
    await page.get(moduleSwitch).trigger('click');
    await flushPromises();
    expect(page.find('[role="alert"]').exists()).toBe(false);
    expect(site.settings.pages.servicesEnabled).toBe(true);
  });

  it('shows a fallback error on network failure and keeps the published price link', async () => {
    const { page } = await mountAdminServices();
    mockedApi.mockRejectedValueOnce(new Error('Network unavailable'));
    await page.get(moduleSwitch).trigger('click');
    await flushPromises();
    expect(page.get('[role="alert"]').text()).toContain('Не удалось');
    expect(page.get(moduleSwitch).attributes('aria-checked')).toBe('true');
    expect(page.find(priceLink).exists()).toBe(true);
  });

  it('keeps the catalogue available but prevents visibility edits when settings fail to load', async () => {
    useSiteStore().error = 'Settings unavailable';
    const { page, button } = await mountAdminServices();
    expect(page.get('[role="alert"]').text()).toBeTruthy();
    expect(page.find(moduleSwitch).exists()).toBe(false);
    expect(button('Категории').element.disabled).toBe(false);
  });

  it('opens the current heading in a dialog and discards edits on cancel', async () => {
    const { page, site, openSettings, button } = await mountAdminServices();
    const initial = site.settings.servicesSection.title;
    expect(page.find('dialog[open]').exists()).toBe(false);
    const title = await openSettings();
    expect(title.element.value).toBe(initial);
    expect(button('Сохранить').element.disabled).toBe(true);
    await title.setValue('Черновик');
    expect(button('Сохранить').element.disabled).toBe(false);
    await button('Отмена').trigger('click');
    expect(page.find('dialog[open]').exists()).toBe(false);
    expect(mockedApi).not.toHaveBeenCalled();
    expect((await openSettings()).element.value).toBe(initial);
  });

  it('saves the heading independently, updates the store and closes the dialog', async () => {
    const { page, site, openSettings, button } = await mountAdminServices(false);
    const section = { ...site.settings.servicesSection, title: 'Прайс салона' };
    const title = await openSettings();
    await title.setValue(section.title);
    mockedApi.mockResolvedValueOnce({ servicesSection: section });
    await button('Сохранить').trigger('click');
    await flushPromises();
    expect(mockedApi).toHaveBeenCalledTimes(1);
    expect(mockedApi).toHaveBeenCalledWith('/admin/site/services-section', {
      method: 'PUT',
      body: section,
    });
    expect(site.settings.servicesSection).toEqual(section);
    expect(site.settings.pages.servicesEnabled).toBe(false);
    expect(page.find('dialog[open]').exists()).toBe(false);
  });

  it('keeps the draft open when a heading update fails', async () => {
    const { page, site, openSettings, button } = await mountAdminServices();
    const initial = site.settings.servicesSection.title;
    const title = await openSettings();
    await title.setValue('Новое название');
    mockedApi.mockRejectedValueOnce(new ApiError(409, 'conflict', 'Обновите данные'));
    await button('Сохранить').trigger('click');
    await flushPromises();
    expect(page.get('dialog[open] [role="alert"]').text()).toContain('Обновите данные');
    expect(title.element.value).toBe('Новое название');
    expect(button('Сохранить').element.disabled).toBe(false);
    expect(site.settings.servicesSection.title).toBe(initial);
  });

  it('never resubmits a stale service draft with the revision from a newer snapshot', async () => {
    const category = { id: 'hair', name: 'Стрижки', slug: 'hair', isActive: true };
    const snapshot = (revision: number, priceFrom: number) => ({
      revision,
      categories: [{ ...category, serviceCount: 1 }],
      services: [
        {
          id: 'cut',
          name: 'Стрижка',
          category,
          categoryId: category.id,
          description: '',
          isActive: true,
          isPopular: false,
          priceFrom,
          priceTo: null,
          durationMinutes: 60,
        },
      ],
    });
    mockedApi.mockResolvedValueOnce(snapshot(2, 1200));
    const { page } = await mountAdminServices();
    const edit = () => page.get('.data-row [title="Редактировать"]').trigger('click');
    await edit();
    const form = page.get('dialog[open] form');
    await form.get('textarea').setValue('Черновик описания');
    mockedApi
      .mockRejectedValueOnce(new ApiError(409, 'conflict', 'Конфликт'))
      .mockResolvedValueOnce(snapshot(3, 1800));
    await form.trigger('submit');
    await flushPromises();
    expect(mockedApi).toHaveBeenNthCalledWith(1, '/admin/services/cut', {
      method: 'PATCH',
      headers: { 'If-Match': '2' },
      body: { description: 'Черновик описания' },
    });
    expect(form.get('textarea').element.value).toBe('Черновик описания');
    expect(form.get<HTMLButtonElement>('[type=submit]').element.disabled).toBe(true);
    await form.trigger('submit');
    expect(mockedApi).toHaveBeenCalledTimes(2);
    expect(page.get('.data-row .col-price').text().replace(/\s/g, '')).toBe('1800₽');
  });
});
