import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import Flash from '../../components/ui/Flash.vue';

describe('web/components/ui/Flash', () => {
  it('renders the .flash class plus the variant class', () => {
    for (const t of ['info', 'ok', 'error'] as const) {
      const w = mount(Flash, {
        props: { type: t },
        slots: { default: 'Hello' },
      });
      expect(w.classes()).toContain('flash');
      expect(w.classes()).toContain(`flash--${t}`);
    }
  });

  it('defaults to type=info', () => {
    const w = mount(Flash, { slots: { default: 'Hi' } });
    expect(w.classes()).toContain('flash--info');
    expect(w.classes()).not.toContain('flash--ok');
  });

  it('has role=status for screen readers', () => {
    const w = mount(Flash, { slots: { default: 'X' } });
    expect(w.attributes('role')).toBe('status');
  });

  it('renders the default slot content', () => {
    const w = mount(Flash, { slots: { default: 'Saved successfully' } });
    expect(w.text()).toBe('Saved successfully');
  });
});
