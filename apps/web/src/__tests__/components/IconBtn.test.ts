import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import IconBtn from '../../components/ui/IconBtn.vue';

describe('web/components/ui/IconBtn', () => {
  it('renders a <button class="icon-btn">', () => {
    const w = mount(IconBtn, { slots: { default: '\u270e' } });
    expect(w.element.tagName).toBe('BUTTON');
    expect(w.classes()).toContain('icon-btn');
  });

  it('applies the .icon-btn--danger class when danger=true', () => {
    const w = mount(IconBtn, { props: { danger: true }, slots: { default: 'X' } });
    expect(w.classes()).toContain('icon-btn--danger');
  });

  it('does not apply the danger class when danger is omitted', () => {
    const w = mount(IconBtn, { slots: { default: 'X' } });
    expect(w.classes()).not.toContain('icon-btn--danger');
  });

  it('passes through title and aria-label', () => {
    const w = mount(IconBtn, {
      props: { title: 'Delete', ariaLabel: 'Delete this item' },
      slots: { default: 'X' },
    });
    expect(w.attributes('title')).toBe('Delete');
    expect(w.attributes('aria-label')).toBe('Delete this item');
  });

  it('disables the button when disabled=true', () => {
    const w = mount(IconBtn, {
      props: { disabled: true },
      slots: { default: 'X' },
    });
    expect((w.element as HTMLButtonElement).disabled).toBe(true);
  });

  it('defaults to type=button', () => {
    const w = mount(IconBtn, { slots: { default: 'X' } });
    expect(w.element.getAttribute('type')).toBe('button');
  });

  it('emits click exactly once when not disabled', async () => {
    const w = mount(IconBtn, { slots: { default: 'X' } });
    await w.trigger('click');
    expect(w.emitted('click')).toHaveLength(1);
  });

  it('does not emit click when disabled', async () => {
    const w = mount(IconBtn, {
      props: { disabled: true },
      slots: { default: 'X' },
    });
    await w.trigger('click');
    expect(w.emitted('click')).toBeUndefined();
  });

  it('renders the default slot content (glyph or SVG)', () => {
    const w = mount(IconBtn, { slots: { default: '<svg class="custom-icon" />' } });
    expect(w.find('svg.custom-icon').exists()).toBe(true);
  });
});
