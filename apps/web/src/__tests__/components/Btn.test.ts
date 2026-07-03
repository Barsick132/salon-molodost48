import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Btn from '../../components/ui/Btn.vue';

describe('web/components/ui/Btn', () => {
  it('renders a default <button> when type is not specified', () => {
    const w = mount(Btn, { slots: { default: 'Click me' } });
    expect(w.element.tagName).toBe('BUTTON');
    expect(w.element.getAttribute('type')).toBe('button');
    expect(w.text()).toBe('Click me');
  });

  it('honours the `type` prop (button/submit/reset)', () => {
    for (const t of ['button', 'submit', 'reset'] as const) {
      const w = mount(Btn, { props: { type: t }, slots: { default: 'X' } });
      expect(w.element.getAttribute('type')).toBe(t);
    }
  });

  it('applies the .btn--primary class when variant=primary', () => {
    const w = mount(Btn, { props: { variant: 'primary' }, slots: { default: 'X' } });
    expect(w.classes()).toContain('btn');
    expect(w.classes()).toContain('btn--primary');
  });

  it('applies the .btn--ghost class when variant=ghost', () => {
    const w = mount(Btn, { props: { variant: 'ghost' }, slots: { default: 'X' } });
    expect(w.classes()).toContain('btn--ghost');
    expect(w.classes()).not.toContain('btn--primary');
  });

  it('applies no variant modifier when variant=default', () => {
    const w = mount(Btn, { props: { variant: 'default' }, slots: { default: 'X' } });
    expect(w.classes()).not.toContain('btn--primary');
    expect(w.classes()).not.toContain('btn--ghost');
  });

  it('applies the .btn--sm class when size=sm', () => {
    const w = mount(Btn, { props: { size: 'sm' }, slots: { default: 'X' } });
    expect(w.classes()).toContain('btn--sm');
  });

  it('applies no size modifier when size=md (default)', () => {
    const w = mount(Btn, { slots: { default: 'X' } });
    expect(w.classes()).not.toContain('btn--sm');
  });

  it('applies the .btn--block class when block=true', () => {
    const w = mount(Btn, { props: { block: true }, slots: { default: 'X' } });
    expect(w.classes()).toContain('btn--block');
  });

  it('disables the button when disabled=true', () => {
    const w = mount(Btn, { props: { disabled: true }, slots: { default: 'X' } });
    expect((w.element as HTMLButtonElement).disabled).toBe(true);
  });

  it('disables the button when loading=true (and shows a spinner)', () => {
    const w = mount(Btn, { props: { loading: true }, slots: { default: 'X' } });
    expect((w.element as HTMLButtonElement).disabled).toBe(true);
    expect(w.find('.spinner').exists()).toBe(true);
  });

  it('does not show the spinner when loading=false', () => {
    const w = mount(Btn, { props: { loading: false }, slots: { default: 'X' } });
    expect(w.find('.spinner').exists()).toBe(false);
  });

  it('emits the click event exactly once when not disabled', async () => {
    const w = mount(Btn, { slots: { default: 'X' } });
    await w.trigger('click');
    expect(w.emitted('click')).toHaveLength(1);
  });

  it('does not emit click when disabled', async () => {
    const w = mount(Btn, { props: { disabled: true }, slots: { default: 'X' } });
    await w.trigger('click');
    expect(w.emitted('click')).toBeUndefined();
  });
});
