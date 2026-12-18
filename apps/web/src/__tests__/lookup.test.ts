import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Lookup from '../components/ui/Lookup.vue';
import ContentIconField from '../components/admin/ContentIconField.vue';

describe('lookup', () => {
  it('filters Russian labels, handles no matches and commits keyboard selection', async () => {
    const wrapper = mount(Lookup, {
      props: {
        label: 'Категория',
        modelValue: 'nails',
        searchable: true,
        options: [
          { key: 'hair', label: 'Стрижка' },
          { key: 'nails', label: 'Маникюр' },
          { key: 'care', label: 'Уход' },
        ],
      },
    });
    await wrapper.get('[role="combobox"]').trigger('click');
    const input = wrapper.get('input');
    await input.setValue('нет');
    expect(wrapper.get('[role="status"]').text()).toBe('Ничего не найдено');
    await input.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await input.setValue(' стРИ ');
    expect(wrapper.findAll('[role="option"]')).toHaveLength(1);
    expect(wrapper.get('[role="option"]').text()).toBe('Стрижка');
    await input.trigger('keydown', { key: 'Enter' });
    expect(wrapper.emitted('update:modelValue')).toEqual([['hair']]);
    expect(wrapper.find('[role="listbox"]').exists()).toBe(false);
    await wrapper.get('[role="combobox"]').trigger('click');
    expect(wrapper.findAll('[role="option"]')).toHaveLength(3);
  });

  it('keeps a legacy symbol until another choice is made', async () => {
    const wrapper = mount(ContentIconField, { props: { modelValue: '✦', maxlength: 20 } });
    expect(wrapper.get('[role="combobox"]').text()).toBe('Свой символ');
    expect(wrapper.get('input').element.value).toBe('✦');
    await wrapper.get('[role="combobox"]').trigger('click');
    await wrapper.get('[aria-selected="true"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toBeUndefined();
    await wrapper.get('[role="combobox"]').trigger('click');
    await wrapper.get('[role="option"]').trigger('click');
    expect(wrapper.emitted('update:modelValue')).toEqual([['']]);
  });
});
