import { reactive } from 'vue';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, flushPromises, mount, RouterLinkStub } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { ProductBlock, ProductDetails, ProductOptions, type Product } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import ProductFields from '@/components/admin/ProductFields.vue';
import ProductsPage from '@/pages/admin/ProductsPage.vue';
import { useDialog } from '@/composables/useDialog';
import { useSiteStore } from '@/stores/site';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  api: vi.fn(),
}));
const request = vi.mocked(api);
const global = { stubs: { RouterLink: RouterLinkStub } };
enableAutoUnmount(afterEach);
beforeEach(() => {
  setActivePinia(createPinia());
  vi.spyOn(useSiteStore(), 'fetch').mockResolvedValue();
  request.mockReset();
});
afterEach(() => vi.restoreAllMocks());

function product(title: string, props: Partial<ProductDetails> = {}): Product {
  return {
    id: crypto.randomUUID(),
    ...ProductDetails.parse({ title, description: title, price: 990, ...props }),
  };
}

async function setup(items: Product[], selection: string[] = []) {
  const options = ProductOptions.parse({});
  request.mockImplementation(async (path) => {
    if (path === '/admin/products') return { items, revision: 4, options };
    if (path === '/admin/blocks')
      return {
        blocks: [
          { type: 'products', payload: { selection } },
          { type: 'promotions', payload: { selection: items.map((row) => row.id) } },
        ],
      };
    if (path === '/services')
      return {
        categories: [
          { id: 'hair', name: 'Стрижки', services: [{}] },
          { id: 'empty', name: 'Нет услуг', services: [] },
        ],
      };
    throw new Error('Unexpected ' + path);
  });
  const wrapper = mount(ProductsPage, { global });
  await flushPromises();
  const button = (name: string) => wrapper.findAll('button').find((btn) => btn.text() === name)!;
  return { wrapper, button, options };
}

it('previews a demo, validates the price and sends the photo only with the final save', async () => {
  const { wrapper, button } = await setup([]);
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:draft');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  await button('Добавить товар').trigger('click');
  await flushPromises();
  const input = (label: string) => wrapper.get('[aria-label="' + label + '"]');
  expect(wrapper.find('dialog .lookup__toggle').exists()).toBe(false);
  await input('Категория товара').setValue('Для волос');
  await input('Название товара').setValue('Масло');
  await input('Описание').setValue('Лёгкое');
  await input('Цена, ₽').setValue('20.5');
  expect(button('Сохранить').element.disabled).toBe(true);
  expect(wrapper.get('.field__error').text()).toContain('целое число');
  await input('Цена, ₽').setValue('2200');
  await input('Демонстрационный товар').setValue(true);
  expect(input('Связанные услуги').text()).not.toContain('Нет услуг');
  await input('Связанные услуги').setValue('hair');
  expect(wrapper.get('aside').text()).toContain('Стрижки');
  expect(wrapper.get('aside').text()).toContain('Демонстрационный');
  const upload = wrapper.get('input[type=file]');
  Object.defineProperty(upload.element, 'files', {
    value: [new File(['data'], 'oil.jpg', { type: 'image/jpeg' })],
  });
  await upload.trigger('change');
  await input('Описание фотографии').setValue('Флакон');
  expect(wrapper.get('aside img').attributes('src')).toBe('blob:draft');
  expect(request.mock.calls.filter(([, init]) => init?.method)).toHaveLength(0);

  await wrapper.get('form').trigger('submit');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products', {
    method: 'POST',
    headers: { 'If-Match': '4' },
    body: expect.any(FormData),
  });
  const form = request.mock.calls.at(-1)![1]!.body as FormData;
  expect((form.get('file') as File).name).toBe('oil.jpg');
  expect(JSON.parse(String(form.get('details')))).toMatchObject({
    title: 'Масло',
    category: 'Для волос',
    price: 2200,
    demo: true,
    serviceCategoryId: 'hair',
    alt: 'Флакон',
    imageUrl: '',
  });
  expect(revoke).toHaveBeenCalledWith('blob:draft');
});

it('offers product categories through the shared lookup without restricting new names', async () => {
  const { wrapper, button } = await setup([
    product('Крем', { category: 'Для рук' }),
    product('Масло', { category: 'Для волос' }),
    product('Бальзам', { category: 'Для волос' }),
  ]);
  await button('Добавить товар').trigger('click');
  await flushPromises();
  const category = wrapper.get<HTMLInputElement>('input[aria-label="Категория товара"]');
  expect(category.attributes('list')).toBeUndefined();
  expect(category.attributes('maxlength')).toBe('60');
  expect(wrapper.get('.lookup__toggle .lucide-chevron-down').attributes('width')).toBe('18');
  await wrapper.get('.lookup__toggle').trigger('click');
  expect(category.attributes('aria-expanded')).toBe('true');
  const options = () => wrapper.findAll('.lookup [role="option"]');
  expect(options().map((option) => option.text())).toEqual(['Для рук', 'Для волос']);
  await options()[0]!.trigger('click');
  expect(category.element.value).toBe('Для рук');
  expect(category.attributes('aria-expanded')).toBe('false');

  await category.setValue('ВОЛ');
  expect(options().map((option) => option.text())).toEqual(['Для волос']);
  expect(category.attributes('aria-activedescendant')).toBeUndefined();
  await category.trigger('keydown', { key: 'ArrowDown' });
  expect(category.attributes('aria-activedescendant')).toBe(options()[0]!.attributes('id'));
  await category.trigger('keydown', { key: 'Enter' });
  expect(category.element.value).toBe('Для волос');
  await category.trigger('keydown', { key: 'ArrowUp' });
  await category.trigger('keydown', { key: 'Escape' });
  expect(category.attributes('aria-expanded')).toBe('false');
  expect(category.element.value).toBe('Для волос');

  await category.setValue('Для');
  await category.trigger('keydown', { key: 'Enter' });
  expect(category.element.value).toBe('Для');
  await category.setValue('Для тела');
  expect(category.attributes('aria-expanded')).toBe('false');
  expect(wrapper.get('aside').text()).not.toContain('Для волос');
  await wrapper.get('[aria-label="Название товара"]').setValue('Мусс');
  expect(wrapper.get('aside').text()).toContain('Для тела');
});

it('keeps unavailable service references and leaves the editor open on conflict', async () => {
  const item = product('Крем', { serviceCategoryId: 'inactive', archived: true });
  const { wrapper, button } = await setup([item]);
  await wrapper.get('.archive-filter input').setValue(true);
  await button('Редактировать').trigger('click');
  await flushPromises();
  expect(wrapper.get('select').element.value).toBe('inactive');
  expect(wrapper.get('dialog').text()).toContain('Товар в архиве');
  await wrapper.get('[aria-label="Название товара"]').setValue('Крем для рук');
  request.mockRejectedValueOnce(new ApiError(409, 'conflict', 'Список изменился'));
  await wrapper.get('form').trigger('submit');
  await flushPromises();
  const { id, ...details } = item;
  expect(request).toHaveBeenLastCalledWith('/admin/products/' + id, {
    method: 'PUT',
    headers: { 'If-Match': '4' },
    body: { ...details, title: 'Крем для рук' },
  });
  expect(wrapper.get('dialog [role=alert]').text()).toContain('Список изменился');
  await button('Отмена').trigger('click');
  expect(wrapper.get('.summary h2').text()).toBe('Крем');
});

it('confirms visibility, archives and restores without changing the homepage selection', async () => {
  const item = product('Спрей');
  const { wrapper, button, options } = await setup([item], [item.id]);
  const enabled = { ...options, enabled: true };
  const { id, ...details } = item;
  const toggle = wrapper.get('[role=switch]');
  await toggle.trigger('click');
  useDialog().answer(false);
  await flushPromises();
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce({ revision: 5, items: [item], options: enabled });
  await toggle.trigger('click');
  useDialog().answer(true);
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products/options', {
    method: 'PUT',
    headers: { 'If-Match': '4' },
    body: enabled,
  });
  expect(wrapper.text()).toContain('Товары доступны');
  request.mockResolvedValueOnce({
    revision: 6,
    items: [{ ...item, archived: true }],
    options: enabled,
  });
  await button('Отправить в архив').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products/' + id, {
    method: 'PUT',
    headers: { 'If-Match': '5' },
    body: { ...details, archived: true },
  });
  expect(wrapper.text()).toContain('Раздел скрыт');
  expect(wrapper.find('.product-row').exists()).toBe(false);
  await wrapper.get('.archive-filter input').setValue(true);
  expect(wrapper.text()).toContain('Выбран для главной');
  await button('Вернуть из архива').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products/' + id, {
    method: 'PUT',
    headers: { 'If-Match': '6' },
    body: details,
  });
});

it('reorders matching products without moving hidden rows, with undo', async () => {
  const a = product('А', { brand: 'X' });
  const b = product('Б', { brand: 'X' });
  const hidden = product('Архив', { brand: 'X', archived: true });
  const other = Array.from({ length: 7 }, (_, i) => product('Крем ' + i));
  const items = [a, hidden, ...other, b];
  const moved = [b, hidden, ...other, a];
  const { wrapper, button, options } = await setup(items);
  await wrapper.get('[type=search]').setValue('x');
  expect(wrapper.findAll('.product-row')).toHaveLength(2);
  expect(wrapper.text()).not.toContain('Выбран для главной');
  request.mockResolvedValueOnce({ revision: 5, items: moved, options });
  await wrapper.get('[aria-label="Переместить выше «Б»"]').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products/order', {
    method: 'PUT',
    headers: { 'If-Match': '4' },
    body: { ids: moved.map((row) => row.id) },
  });
  expect(wrapper.get('.summary h2').text()).toBe('Б');
  await button('Отменить перенос').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/admin/products/order', {
    method: 'PUT',
    headers: { 'If-Match': '5' },
    body: { ids: items.map((row) => row.id) },
  });
});

it('edits the homepage independently, preserving archived picks and their positions', async () => {
  const first = product('Масло', { demo: true });
  const second = product('Крем');
  const archived = product('Скраб', { archived: true });
  const items = [first, second, archived];
  const model = reactive(ProductBlock.parse({ selection: [archived.id] }));
  const wrapper = mount(ProductFields, {
    props: {
      products: { options: ProductOptions.parse({}), items },
      modelValue: model,
      loading: false,
      failed: false,
    },
    global,
  });
  expect(wrapper.findAll('.picker button')).toHaveLength(2);
  expect(wrapper.text()).toContain('место сохранено');
  expect(wrapper.get('[aria-label="Масло"]').text()).toContain('Демо');
  await wrapper.get('[aria-label="Крем"]').trigger('click');
  await wrapper.get('[aria-label="Масло"]').trigger('click');
  await wrapper.get('[aria-label="Переместить выше «Масло»"]').trigger('click');
  expect(model.selection).toEqual([archived.id, first.id, second.id]);
  await wrapper.get('[aria-label="Убрать из подборки «Скраб»"]').trigger('click');
  expect(model.selection).toEqual([first.id, second.id]);
  expect(items).toEqual([first, second, archived]);
});
