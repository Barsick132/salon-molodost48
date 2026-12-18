import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { socialNetworks } from '@molodost/shared';
import SocialLinks from '@/components/public/SocialLinks.vue';
import { publicProfiles, socialRows } from '@/utils/socials';

describe('social network display', () => {
  it('recovers the existing VK profile without renaming or publishing unknown links', () => {
    const url = 'https://vk.ru/salon_molodost48';
    const raw = {
      ВК: url,
      Other: 'https://example.org/private',
      VK: 'https://vk.com/duplicate',
      old: '',
    };
    expect(socialRows(raw)).toEqual([
      { key: 'vk', url },
      { key: '', url: raw.Other },
      { key: 'vk', url: raw.VK },
    ]);
    expect(publicProfiles(raw)).toMatchObject([{ label: 'ВКонтакте', url }]);
  });

  it.each([false, true])('renders every logo with an accessible link, compact=%s', (compact) => {
    const profiles = publicProfiles(
      Object.fromEntries(socialNetworks.map((n) => [n.key, n.example])),
    );
    const wrapper = mount(SocialLinks, { props: { profiles, compact } });
    expect(wrapper.findAll('a')).toHaveLength(socialNetworks.length);
    for (const network of socialNetworks) {
      const link = wrapper.get('a[aria-label="' + network.label + '"]');
      expect(link.attributes('href')).toBe(network.example);
      expect(link.text()).toBe(compact ? '' : network.label);
      expect(link.get('svg').attributes('aria-hidden')).toBe('true');
      expect(link.get('path').attributes('d')).toBeTruthy();
    }
  });
});
