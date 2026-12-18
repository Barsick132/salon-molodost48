import { describe, expect, it } from 'vitest';
import { ContactDto, socialNetworks, networkForUrl } from '../index.js';

describe('social profiles', () => {
  it('accepts each network’s example and canonicalizes legacy names', () => {
    for (const { key, label, example } of socialNetworks) {
      expect(ContactDto.parse({ socials: { [label]: example } }).socials).toEqual({
        [key]: example,
      });
    }
    const vk = 'https://vk.ru/salon_molodost48';
    for (const name of ['ВК', 'vk', 'VK', 'ВКонтакте']) {
      expect(ContactDto.parse({ socials: { [name]: vk } }).socials).toEqual({ vk });
    }
    expect(networkForUrl('https://www.vk.com/salon')?.key).toBe('vk');
    expect(networkForUrl('https://api.whatsapp.com/send?phone=79999999999')?.key).toBe('whatsapp');
    expect(networkForUrl('https://t.me/+example')?.key).toBe('telegram');
  });

  it.each([
    { custom: 'https://vk.com/example' },
    { vk: 'https://t.me/example' },
    { vk: 'http://vk.ru/example' },
    { vk: 'https://vk.com.not-vk.example/x' },
    { vk: 'https://not-vk.com/x' },
    { vk: 'https://example.org@vk.ru/page' },
    { vk: 'https://vk.ru:8080/page' },
    { vk: 'https://vk.ru/a b' },
    { vk: 'https://vk.ru/away.php?to=https://example.org' },
    { youtube: 'https://www.youtube.com/redirect?q=https://example.org' },
    { vk: 'https://vk.ru/' },
    { vk: 'https://[bad' },
    { vk: 'https://vk.ru/a', ВК: 'https://vk.com/b' },
  ])('rejects unsupported or ambiguous links %o', (socials) => {
    expect(ContactDto.safeParse({ socials }).success).toBe(false);
  });
});
