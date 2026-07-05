import { describe, it, expect } from 'vitest';
import { mount } from '@vue/test-utils';
import Radio from '@/components/ui/Radio.vue';
import Checkbox from '@/components/ui/Checkbox.vue';

describe('Radio', () => {
  it('renders the label text when no default slot is given', () => {
    const w = mount(Radio, { props: { modelValue: '', value: 'a', label: 'Alpha' } });
    expect(w.text()).toContain('Alpha');
  });

  it('marks the visible control as checked when modelValue matches value', () => {
    const w = mount(Radio, { props: { modelValue: 'a', value: 'a', label: 'Alpha' } });
    expect(w.classes()).toContain('radio--checked');
    expect(w.find('input[type=radio]').element.checked).toBe(true);
  });

  it('does not mark the control as checked when modelValue differs', () => {
    const w = mount(Radio, { props: { modelValue: 'b', value: 'a', label: 'Alpha' } });
    expect(w.classes()).not.toContain('radio--checked');
    expect(w.find('input[type=radio]').element.checked).toBe(false);
  });

  it('emits update:modelValue with the value prop on change', async () => {
    const w = mount(Radio, { props: { modelValue: 'a', value: 'b', label: 'Beta' } });
    await w.find('input[type=radio]').setValue();
    const events = w.emitted('update:modelValue');
    expect(events).toBeTruthy();
    expect(events?.[0]?.[0]).toBe('b');
  });

  it('applies the disabled modifier when disabled is true', () => {
    const w = mount(Radio, { props: { modelValue: 'a', value: 'a', disabled: true, label: 'A' } });
    expect(w.classes()).toContain('radio--disabled');
    expect(w.find('input[type=radio]').element.disabled).toBe(true);
  });
});

describe('Checkbox', () => {
  it('renders the label text when no default slot is given', () => {
    const w = mount(Checkbox, { props: { modelValue: false, label: 'Принимаю' } });
    expect(w.text()).toContain('Принимаю');
  });

  it('marks the control as checked when modelValue is true', () => {
    const w = mount(Checkbox, { props: { modelValue: true, label: 'A' } });
    expect(w.classes()).toContain('check--checked');
    expect(w.find('input[type=checkbox]').element.checked).toBe(true);
  });

  it('emits update:modelValue with the new boolean on change', async () => {
    const w = mount(Checkbox, { props: { modelValue: false, label: 'A' } });
    await w.find('input[type=checkbox]').setValue(true);
    const events = w.emitted('update:modelValue');
    expect(events).toBeTruthy();
    expect(events?.[0]?.[0]).toBe(true);
  });

  it('treats undefined / null as unchecked without throwing', () => {
    expect(() => mount(Checkbox, { props: { modelValue: undefined, label: 'A' } })).not.toThrow();
    expect(() => mount(Checkbox, { props: { modelValue: null, label: 'A' } })).not.toThrow();
  });

  it('applies the disabled modifier when disabled is true', () => {
    const w = mount(Checkbox, { props: { modelValue: false, disabled: true, label: 'A' } });
    expect(w.classes()).toContain('check--disabled');
    expect(w.find('input[type=checkbox]').element.disabled).toBe(true);
  });
});
