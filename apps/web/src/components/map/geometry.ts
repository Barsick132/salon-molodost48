import type { DistrictMap, SiteMap } from '@molodost/shared';

// Local plane in metres. Origin is OSM building 90488160, north up.
export type Point = Pick<DistrictMap, 'x' | 'y'>;
export function defaultDistrict(address: string): DistrictMap {
  return { address, x: 0, y: 0, level: 2, marker: 'logo', imageUrl: '', note: '' };
}
export function location(map: SiteMap, address: string) {
  if (!map.hidden && map.provider === 'salon' && map.district?.address === address)
    return map.district;
}

export function destination(pin: Point) {
  return [(52.6019331 - pin.y / 111280).toFixed(7), (39.5806405 + pin.x / 67750).toFixed(7)].join(
    ',',
  );
}

export const scales = [0.54, 0.74, 1, 1.5, 2.35];
const clamp = (value: number, limit: number) => Math.min(limit, Math.max(-limit, value));
export function viewport(width: number, height: number, level: number, center: Point) {
  const ratio = Math.max(
    width / 1720,
    height / 1460,
    Math.max(0.84, Math.min(1.42, width / 580)) * scales[level]!,
  );
  const w = width / ratio,
    h = height / ratio;
  const left = clamp(center.x, Math.max(0, 875 - w / 2)) - w / 2;
  const top = clamp(center.y, Math.max(0, 745 - h / 2)) - h / 2;
  return {
    left,
    top,
    ratio,
    box: [left, top, w, h].join(' '),
    screen: (point: Point) => ({ x: (point.x - left) * ratio, y: (point.y - top) * ratio }),
    point: (x: number, y: number) => ({
      x: Math.round(left + x / ratio),
      y: Math.round(top + y / ratio),
    }),
  };
}

// Place lettering along straight stretches, separate from the pin and controls.
export const streets = [
  ['ул. Пушкина', -37, -153, 86],
  ['ул. Пушкина', -27, -14, 86],
  ['Первомайская ул.', 105, -107, -3.4],
  ['Октябрьская ул.', 82, 64, -3.4],
  ['ул. Неделина', -2, 197, 28],
  ['ул. Горького', 281, -32, 86],
  ['Советская ул.', -110, -229, -3.4],
  ['Первомайская ул.', -122, -95, -3.4],
  ['ул. Мичурина', -346, 168, -59],
  ['ул. Неделина', -312, 36, 28],
  ['ул. Неделина', 342, 382, 27],
  ['Крайняя ул.', -362, -362, 87],
  ['ул. 8 Марта', -80, -529, -3.4],
  ['ул. Льва Толстого', 408, -405, -3],
  ['ул. Барашева', 493, 34, 86],
  ['Октябрьская ул.', 592, 33, -3.3],
  ['Первомайская ул.', 528, -130, -3.3],
  ['Торговая пл.', 392, 224, -3.6],
  ['ул. Ворошилова', 590, -365, 85],
  ['пл. Победы', -460, -164, -83],
  ['ул. Горького', 266, -335, 86],
  ['ул. Пушкина', -20, 77, 87],
] as const;
