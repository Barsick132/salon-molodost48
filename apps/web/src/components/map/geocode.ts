import { MapOrigin } from '@molodost/shared';

export type Place = { label: string; origin: MapOrigin };
export function parseCoordinates(text: string): MapOrigin | undefined {
  const pair = text
    .trim()
    .match(/^([+-]?\d{1,2}(?:\.\d+)?)\s*(?:[,;]|\s)\s*([+-]?\d{1,3}(?:\.\d+)?)$/);
  if (!pair) return;
  return MapOrigin.safeParse({ lat: Number(pair[1]), lon: Number(pair[2]) }).data;
}

// Compare the full address, including the kind of street and house suffix.
// Photon also returns nearby streets and businesses for imperfect searches.
function parts(address: string) {
  return address
    .trim()
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/^(?:г\.\s*|г\s+|город\s+)/u, '')
    .replace(/(^|[,\s])(?:д\.|дом\s+|д\s+)\s*(?=\d)/gu, ' ')
    .replace(/(^|[,\s])ул\.\s*/gu, ' улица ')
    .replace(/(^|[,\s])(?:пр-т|просп\.)\s*/gu, ' проспект ')
    .replace(/(^|[,\s])ул(?=\s)/gu, ' улица ')
    .replace(/[.,\s]+/gu, ' ')
    .trim();
}

type Feature = {
  properties?: Record<string, unknown>;
  geometry?: { type?: string; coordinates?: unknown };
};

export function houses(address: string, data: unknown): Place[] {
  if (!data || typeof data !== 'object' || !('features' in data) || !Array.isArray(data.features))
    return [];
  const query = parts(address);
  const places = new Map<string, Place>();
  for (const feature of data.features.slice(0, 10) as Feature[]) {
    const p = feature?.properties;
    const coords = feature?.geometry?.coordinates;
    if (!p || feature.geometry?.type !== 'Point' || !Array.isArray(coords)) continue;
    const origin = MapOrigin.safeParse({ lat: coords[1], lon: coords[0] });
    if (!origin.success) continue;
    const { city, street, housenumber } = p;
    if (
      typeof city !== 'string' ||
      !city ||
      typeof street !== 'string' ||
      !street ||
      typeof housenumber !== 'string' ||
      !housenumber
    )
      continue;
    const house = [city, street, housenumber].join(', ');
    const label = typeof p.state === 'string' && p.state !== city ? house + ' · ' + p.state : house;
    const key = label + '|' + origin.data.lat + ',' + origin.data.lon;
    const streetFirst = street.replace(/^(.+) (улица|проспект|переулок|шоссе|бульвар)$/iu, '$2 $1');
    const exact =
      p.osm_key === 'building' &&
      [street, streetFirst].some((name) => parts([city, name, housenumber].join(', ')) === query);
    if (exact) places.set(key, { label, origin: origin.data });
  }
  return Array.from(places.values());
}

export function exactHouse(choices: Place[]) {
  return choices.length === 1 ? choices[0]!.origin : undefined;
}

// Only on an admin's explicit save or "Найти по адресу", never from
// a visitor's page or as the administrator types.
export async function findHouses(address: string, signal?: AbortSignal) {
  const url = new URL('https://photon.komoot.io/api/');
  url.searchParams.set('q', parts(address));
  url.searchParams.set('limit', '8');
  url.searchParams.set('countrycode', 'RU');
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
    if (!response.ok) throw new Error('Lookup unavailable');
    return houses(address, await response.json());
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', abort);
  }
}
