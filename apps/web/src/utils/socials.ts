import { h } from 'vue';
import { networkForUrl, socialNetworks } from '@molodost/shared';
import { socialPaths } from './social-paths';

export const networkOptions = socialNetworks.map(({ key, label, example }) => ({
  key,
  label,
  example,
  icon: ({ size = 22 }: { size?: number }) =>
    h(
      'svg',
      {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'currentColor',
        'aria-hidden': 'true',
        focusable: 'false',
      },
      [h('path', { d: socialPaths[key], 'fill-rule': 'evenodd' })],
    ),
}));

// Previous versions stored arbitrary labels (including «ВК»). Identify the
// actual network by its destination. Keep invalid rows editable in the admin.
export function socialRows(raw: Record<string, string>) {
  return Object.values(raw)
    .filter(Boolean)
    .map((url) => ({
      key: networkForUrl(url)?.key ?? '',
      url,
    }));
}

export function publicProfiles(raw: Record<string, string>) {
  const seen = new Set<string>();
  return socialRows(raw).flatMap(({ key, url }) => {
    const option = networkOptions.find((item) => item.key === key);
    if (!option || seen.has(key)) return [];
    seen.add(key);
    return [{ ...option, url }];
  });
}
