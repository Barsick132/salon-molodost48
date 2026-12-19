import { MapOrigin } from '@molodost/shared';

export type Place = { label: string; origin: MapOrigin; confirm: boolean };
export function parseCoordinates(text: string): MapOrigin | undefined {
  const pair = text
    .trim()
    .match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*(?:[,;]|\s)\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  if (!pair) return;
  return MapOrigin.safeParse({ lat: Number(pair[1]), lon: Number(pair[2]) }).data;
}

// Only normalise equivalent spellings. Do not remove a building suffix, a
// subdivision or an explicit street type when deciding on automatic placement.
const letters: Record<string, string> = {
  a: 'а',
  b: 'в',
  c: 'с',
  e: 'е',
  h: 'н',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
};
function parts(value: string) {
  return value
    .trim()
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/^(\d{6}[,\s]+)?(россия[,\s]+)?/u, '')
    .replace(/(^|[,\s])(?:г\.|г\s+|город\s+)\s*(?=[а-я])/gu, ' ')
    .replace(/(^|[,\s])(?:д\.|дом\s+|д\s+|№)\s*(?=\d)/gu, ' ')
    .replace(/(^|[,\s])ул(?:\.|(?=[,\s]))\s*/gu, ' улица ')
    .replace(/(^|[,\s])(?:пр-?кт|пр-т|просп\.?)\s*(?=[,\s.]|$)/gu, ' проспект ')
    .replace(/(^|[,\s])пер\.\s*/gu, ' переулок ')
    .replace(/(^|[,\s])пл\.\s*/gu, ' площадь ')
    .replace(/(^|[,\s])обл\.\s*/gu, ' область ')
    .replace(/[.,\s]+/gu, ' ')
    .trim()
    .replace(/(\d)\s*(?:корпус|корп|к)\s*(?=\d)/gu, '$1к')
    .replace(/(\d)\s*(?:строение|стр|с)\s*(?=\d)/gu, '$1с')
    .replace(/(\d)\s*([а-яabcehkmoptx])$/u, (_, n: string, s: string) => n + (letters[s] ?? s));
}

type Feature = {
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: unknown };
};

const streetKind = 'улица|проспект|переулок|шоссе|бульвар|площадь|проезд|набережная|аллея';
const prefix = new RegExp('^(' + streetKind + ') (.+)$', 'u');
const suffix = new RegExp('^(.+) (' + streetKind + ')$', 'u');
function streetVariants(street: string) {
  const text = parts(street);
  const start = prefix.exec(text);
  const end = suffix.exec(text);
  if (start) return [text, start[2] + ' ' + start[1], start[2]!];
  if (end) return [text, end[2] + ' ' + end[1], end[1]!];
  return [text];
}

function candidate(query: string, feature: Feature) {
  const p = feature?.properties;
  const coords = feature?.geometry?.coordinates;
  if (!p || feature.geometry?.type !== 'Point' || !Array.isArray(coords)) return;
  const origin = MapOrigin.safeParse({ lat: coords[1], lon: coords[0] });
  if (!origin.success) return;
  const { city, street, housenumber } = p;
  if (
    typeof city !== 'string' ||
    !city.trim() ||
    typeof street !== 'string' ||
    !street.trim() ||
    typeof housenumber !== 'string' ||
    !housenumber.trim()
  )
    return;
  const building = p.osm_key === 'building' || (p.osm_key === 'place' && p.osm_value === 'house');
  if (!building && p.type !== 'house') return;
  const state = typeof p.state === 'string' && p.state !== city ? p.state : '';
  const variants = streetVariants(street).map((name) => parts(name + ' ' + housenumber));
  const namedCity = parts(city);
  const inCity = variants.some(
    (v) =>
      query === namedCity + ' ' + v ||
      (state && query === parts(state) + ' ' + namedCity + ' ' + v),
  );
  if (!inCity && !variants.includes(query)) return;
  const name = !building && typeof p.name === 'string' ? p.name : '';
  return {
    addressKey: JSON.stringify([state, city, street, housenumber].map(parts)),
    origin: origin.data,
    label: [[city, street, housenumber].join(', '), state, name].filter(Boolean).join(' · '),
    confirm: !building || !inCity,
    building,
  };
}
export function houses(address: string, data: unknown): Place[] {
  if (!data || typeof data !== 'object' || !('features' in data) || !Array.isArray(data.features))
    return [];
  const query = parts(address);
  const matches = data.features
    .slice(0, 20)
    .map((feature) => candidate(query, feature))
    .filter((match) => match !== undefined);
  // A shop is redundant only if the building at that exact address is present.
  // A similarly named lane, another city or a different region still matters.
  const buildings = new Set(matches.filter((m) => m.building).map((m) => m.addressKey));
  const choices = new Map<string, Place>();
  for (const { origin, label, confirm, building, addressKey } of matches) {
    if (!building && buildings.has(addressKey)) continue;
    choices.set(addressKey + ':' + origin.lat + ',' + origin.lon, { origin, label, confirm });
  }
  return [...choices.values()];
}

export function exactHouse(choices: Place[]) {
  return choices.length === 1 && !choices[0]!.confirm ? choices[0]!.origin : undefined;
}

// Only on an admin's explicit save or "Найти по адресу", never from
// a visitor's page or as the administrator types.
export class ProviderRefusal extends Error {}
export async function searchPhoton(address: string, signal?: AbortSignal) {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', parts(address));
  url.searchParams.set('limit', '20');
  url.searchParams.set('countrycode', 'RU');
  // Photon otherwise localises the city via Accept-Language (e.g. Lipetsk),
  // breaking the exact address check. This server supports 'default', not 'ru'.
  url.searchParams.set('lang', 'default');
  if (signal?.aborted) throw signal.reason;
  const controller = new AbortController();
  const abort = () => controller.abort();
  signal?.addEventListener('abort', abort, { once: true });
  const timer = setTimeout(abort, 5000);
  try {
    const response = await fetch(url, {
      signal: controller.signal,
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (response.status >= 400 && response.status < 500)
      throw new ProviderRefusal('Lookup rejected');
    if (!response.ok) throw new Error('Lookup unavailable');
    const data = await response.json();
    if (!Array.isArray(data?.features)) throw new Error('Invalid lookup response');
    return houses(address, data);
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
