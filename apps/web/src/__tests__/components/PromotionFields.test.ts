import { reactive } from 'vue';
import { afterEach, describe, expect, it } from 'vitest';
import { enableAutoUnmount, mount, RouterLinkStub } from '@vue/test-utils';
import {
  MAX_HOME_PROMOTIONS,
  PromotionBlock,
  PromotionDetails,
  PromotionOptions,
  type Promotion,
} from '@molodost/shared';
import PromotionFields from '@/components/admin/PromotionFields.vue';

enableAutoUnmount(afterEach);

function offer(title: string, details: Partial<PromotionDetails> = {}): Promotion {
  return {
    id: crypto.randomUUID(),
    ...PromotionDetails.parse({ title, description: title, ...details }),
  };
}

function setup(items: Promotion[], selection: string[] = []) {
  const model = reactive(PromotionBlock.parse({ selection }));
  const wrapper = mount(PromotionFields, {
    props: {
      promotions: { options: PromotionOptions.parse({}), items },
      modelValue: model,
      loading: false,
      failed: false,
    },
    global: { stubs: { RouterLink: RouterLinkStub } },
    attachTo: document.body,
  });
  return { model, wrapper };
}

describe('Homepage promotion selection', () => {
  it('can be prepared while disabled and keeps archived and expired places until removed', async () => {
    const archived = offer('Уход', { archived: true });
    const expired = offer('Макияж', { endDate: '2001-01-01' });
    const future = offer('Маникюр', { startDate: '2999-01-01' });
    const initial = [expired.id, archived.id];
    const { wrapper, model } = setup([archived, expired, future], initial);
    expect(wrapper.text()).toContain('Модуль выключен');
    expect(wrapper.findAll('[aria-pressed]')).toHaveLength(1);
    expect(wrapper.text()).toContain('В архиве');
    expect(wrapper.text()).toContain('Завершена');
    const pick = wrapper.get('[aria-label="Маникюр"]');
    expect(pick.text()).toContain('Запланирована');
    await pick.trigger('click');
    expect(model.selection).toEqual([...initial, future.id]);
    await wrapper.get('[aria-label="Убрать из подборки «Уход»"]').trigger('click');
    expect(model.selection).toEqual([expired.id, future.id]);
    expect(initial).toEqual([expired.id, archived.id]);
  });

  it('moves items by button or handle without changing the module order', async () => {
    const first = offer('Цвет');
    const second = offer('Укладка');
    const items = [first, second];
    const { wrapper, model } = setup(items);
    await wrapper.get('[aria-label="Укладка"]').trigger('click');
    await wrapper.get('[aria-label="Цвет"]').trigger('click');
    const up = wrapper.get<HTMLButtonElement>('[aria-label="Переместить выше «Цвет»"]');
    up.element.focus();
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Переместить выше «Цвет»');
    await up.trigger('click');
    expect(model.selection).toEqual([first.id, second.id]);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Переместить ниже «Цвет»');
    const [source, target] = wrapper.findAll('li');
    await source!.get('[draggable]').trigger('dragstart');
    await target!.trigger('drop');
    expect(model.selection).toEqual([second.id, first.id]);
    expect(items.map((item) => item.id)).toEqual([first.id, second.id]);
  });

  it('keeps the limit and the current selection while searching or refreshing', async () => {
    const items = Array.from({ length: MAX_HOME_PROMOTIONS + 1 }, (_, i) => offer('Акция ' + i));
    const { model, wrapper } = setup(
      items,
      items.slice(1).map((item) => item.id),
    );
    const picker = wrapper.get<HTMLButtonElement>('[aria-label="Акция 0"]');
    expect(picker.element.disabled).toBe(true);
    await wrapper.get('[aria-label="Акция 1"]').trigger('click');
    await wrapper.get('[type="search"]').setValue('акция 0');
    expect(wrapper.findAll('[aria-pressed]')).toHaveLength(1);
    await picker.trigger('click');
    expect(model.selection).toHaveLength(MAX_HOME_PROMOTIONS);
    expect(model.selection.at(-1)).toBe(items[0]!.id);
    await wrapper.get('.links button').trigger('click');
    expect(wrapper.emitted('refresh')).toHaveLength(1);
    await wrapper.setProps({ failed: true });
    expect(wrapper.get('[role="alert"]').text()).toContain('Не удалось');
    expect(model.selection).toHaveLength(MAX_HOME_PROMOTIONS);
  });
});
