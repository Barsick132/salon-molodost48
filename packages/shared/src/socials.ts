import { z } from 'zod';

// Use the same list when offering a choice, validating a write and reading old links.
export const socialNetworks = [
  {
    key: 'vk',
    label: 'ВКонтакте',
    example: 'https://vk.ru/salon',
    hosts: ['vk.ru', 'vk.com', 'm.vk.ru', 'm.vk.com'],
  },
  {
    key: 'telegram',
    label: 'Telegram',
    example: 'https://t.me/salon',
    hosts: ['t.me', 'telegram.me'],
  },
  {
    key: 'whatsapp',
    label: 'WhatsApp',
    example: 'https://wa.me/79001234567',
    hosts: ['wa.me', 'whatsapp.com', 'api.whatsapp.com', 'chat.whatsapp.com'],
  },
  { key: 'max', label: 'MAX', example: 'https://max.ru/salon', hosts: ['max.ru'] },
  {
    key: 'ok',
    label: 'Одноклассники',
    example: 'https://ok.ru/group/123456',
    hosts: ['ok.ru', 'm.ok.ru', 'odnoklassniki.ru'],
  },
  {
    key: 'instagram',
    label: 'Instagram',
    example: 'https://instagram.com/salon',
    hosts: ['instagram.com'],
  },
  {
    key: 'youtube',
    label: 'YouTube',
    example: 'https://youtube.com/@salon',
    hosts: ['youtube.com', 'm.youtube.com'],
  },
  {
    key: 'tiktok',
    label: 'TikTok',
    example: 'https://tiktok.com/@salon',
    hosts: ['tiktok.com', 'm.tiktok.com'],
  },
] as const;

export function networkForUrl(href: string) {
  if (!/^https:\/\//i.test(href) || /[\s\\]/.test(href)) return;
  try {
    const url = new URL(href);
    if (url.username || url.password || url.port) return;
    const path = decodeURIComponent(url.pathname);
    if (
      !/^\/[^/\s]/.test(path) ||
      /^\/(?:away\.php|redirect|share\.php|sharer\.php|external)(?:\/|$)/i.test(path)
    )
      return;
    const host = url.hostname.replace(/^www\./, '');
    return socialNetworks.find((network) => network.hosts.some((domain) => domain === host));
  } catch {
    return;
  }
}

export const SocialProfiles = z
  .record(z.string().min(1).max(40), z.string().trim().max(2048))
  .transform((raw, ctx) => {
    const links: Record<string, string> = {};
    for (const [name, url] of Object.entries(raw)) {
      const id = name.trim().toLowerCase();
      const network = socialNetworks.find(
        ({ key, label }) =>
          key === id || label.toLowerCase() === id || (key === 'vk' && id === 'вк'),
      );
      if (!network || network.key in links || (url && networkForUrl(url) !== network)) {
        ctx.addIssue({
          code: 'custom',
          path: [name],
          message: 'Проверьте соцсеть и адрес профиля.',
        });
        return z.NEVER;
      }
      links[network.key] = url;
    }
    return links;
  });
