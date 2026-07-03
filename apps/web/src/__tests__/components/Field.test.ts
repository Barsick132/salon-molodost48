import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Field from '../../components/ui/Field.vue';

describe('web/components/ui/Field', () => {
  it('renders the label text when label is provided', () => {
    const w = mount(Field, {
      props: { label: 'Email' },
      slots: { default: '<input type="email" />' },
    });
    expect(w.text()).toContain('Email');
  });

  it('renders nothing in the label slot when label is omitted', () => {
    const w = mount(Field, { slots: { default: '<input />' } });
    expect(w.find('.field__label').exists()).toBe(false);
  });

  it('renders the required marker (*) when required=true', () => {
    const w = mount(Field, {
      props: { label: 'Email', required: true },
      slots: { default: '<input />' },
    });
    expect(w.find('.field__required').exists()).toBe(true);
    expect(w.text()).toContain('*');
  });

  it('omits the required marker when required is not set', () => {
    const w = mount(Field, {
      props: { label: 'Email' },
      slots: { default: '<input />' },
    });
    expect(w.find('.field__required').exists()).toBe(false);
  });

  it('renders the hint when hint is provided and there is no error', () => {
    const w = mount(Field, {
      props: { hint: 'Enter your work email.' },
      slots: { default: '<input />' },
    });
    expect(w.find('.field__hint').exists()).toBe(true);
    expect(w.text()).toContain('Enter your work email.');
  });

  it('renders the error with role="alert" when error is provided', () => {
    const w = mount(Field, {
      props: { error: 'Required field' },
      slots: { default: '<input />' },
    });
    const errorEl = w.find('.field__error');
    expect(errorEl.exists()).toBe(true);
    expect(errorEl.attributes('role')).toBe('alert');
    expect(w.text()).toContain('Required field');
  });

  it('prefers error over hint when both are provided', () => {
    const w = mount(Field, {
      props: { hint: 'This is a hint', error: 'This is an error' },
      slots: { default: '<input />' },
    });
    expect(w.find('.field__error').exists()).toBe(true);
    expect(w.find('.field__hint').exists()).toBe(false);
    expect(w.text()).toContain('This is an error');
    expect(w.text()).not.toContain('This is a hint');
  });

  it('renders as <label> by default so the input is associated', () => {
    const w = mount(Field, { slots: { default: '<input />' } });
    expect(w.element.tagName).toBe('LABEL');
  });

  it('renders as a <div> when as="div" is passed', () => {
    const w = mount(Field, { props: { as: 'div' }, slots: { default: '<input />' } });
    expect(w.element.tagName).toBe('DIV');
  });

  it('forwards default slot content unchanged', () => {
    const w = mount(Field, {
      slots: { default: '<input class="my-input" />' },
    });
    expect(w.find('input.my-input').exists()).toBe(true);
  });
});
