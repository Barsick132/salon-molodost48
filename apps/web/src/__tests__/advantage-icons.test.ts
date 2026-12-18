import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { contentIcon, contentIcons } from '../utils/advantage-icons.js';
import ContentIcon from '../components/ui/ContentIcon.vue';

describe('icons in site content', () => {
  it('recognises all existing keys and offers each choice once', () => {
    const keys = contentIcons.map((entry) => entry.key);
    expect(keys).toEqual(
      expect.arrayContaining(['tag', 'shield', 'clock', 'coffee', 'star', 'scissors', 'sparkles']),
    );
    expect(new Set(keys).size).toBe(keys.length);
  });

  it.each(contentIcons)('renders $key as a theme-aware Lucide SVG', ({ key }) => {
    const icon = mount(ContentIcon, { props: { name: key } }).get('svg.lucide');
    expect(icon.attributes('stroke')).toBe('currentColor');
    expect(icon.attributes('width')).toBe('22');
    expect(icon.attributes('viewBox')).toBe('0 0 24 24');
    expect(icon.attributes('aria-hidden')).toBe('true');
  });

  it('uses the requested size and reacts to selection changes', async () => {
    const icon = mount(ContentIcon, { props: { name: 'tag', size: 40 } });
    expect(icon.get('svg').attributes('width')).toBe('40');
    expect(icon.get('svg').attributes('height')).toBe('40');
    await icon.setProps({ name: 'star' });
    expect(icon.find('svg.lucide-star').exists()).toBe(true);
  });

  it('preserves custom symbols as plain text and supports clearing the field', async () => {
    expect(contentIcon('constructor')).toBeUndefined();
    const icon = mount(ContentIcon, { props: { name: '<i>✦</i>' } });
    expect(icon.text()).toBe('<i>✦</i>');
    expect(icon.find('i').exists()).toBe(false);
    await icon.setProps({ name: '' });
    expect(icon.text()).toBe('');
  });
});
