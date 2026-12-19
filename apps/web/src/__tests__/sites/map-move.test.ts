import { expect, it, describe, vi } from 'vitest';
import { houses, exactHouse, parseCoordinates, searchPhoton } from '@/components/map/geocode';
import { defaultDistrict, location, localAddress } from '@/components/map/location';
import { destination } from '@/components/map/geometry';
import { defaultSettings, settingsRoute } from '../../../sites/content';

const address = 'г. Воронеж, Московский проспект, д. 5';
const origin = { lat: 51.6798068, lon: 39.1841693 };
const building = {
  geometry: { type: 'Point', coordinates: [origin.lon, origin.lat] },
  properties: {
    osm_key: 'building',
    city: 'Воронеж',
    street: 'Московский проспект',
    housenumber: '5',
  },
};
const typo = 'г. Вронеж, ул.Московская, д. 5';
function localSettings() {
  const settings = defaultSettings();
  const old = {
    ...defaultDistrict(settings.contact.address),
    note: 'Помещение № 6',
    x: -31,
    y: 4,
    level: 3,
    marker: 'scissors' as const,
  };
  settings.map = { ...settings.map, provider: 'salon', district: old };
  return settings;
}
const contactURL = new URL('https://salon.test/api/admin/site/contact');

describe('переезд салона', () => {
  // An English language preference used to translate the city alone. Russian
  // street and house values were correct but the full address was discarded.
  it.each([
    [
      'г. Липецк, ул. Ангарская, д. 23А',
      'Липецк',
      'Lipetsk',
      'Ангарская улица',
      '23А',
      52.583635,
      39.4761357,
    ],
    [
      'г. Липецк, ул. Ангарская, д. 23',
      'Липецк',
      'Lipetsk',
      'Ангарская улица',
      '23',
      52.5841229,
      39.4770166,
    ],
    [
      'г. Воронеж, ул. Кольцовская, д. 52',
      'Воронеж',
      'Voronezh',
      'Кольцовская улица',
      '52',
      51.6680376,
      39.1912078,
    ],
  ])(
    'uses local names for %s, regardless of the browser language',
    async (input, city, englishName, street, housenumber, lat, lon) => {
      const request = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
        const language = new URL(String(url)).searchParams.get('lang');
        if (language && language !== 'default') return new Response(null, { status: 400 });
        const feature = {
          geometry: { type: 'Point', coordinates: [lon, lat] },
          properties: {
            city: language === 'default' ? city : englishName,
            street,
            housenumber,
            osm_key: 'building',
            type: 'house',
          },
        };
        const neighbour = {
          ...feature,
          geometry: { type: 'Point', coordinates: [lon + 0.001, lat] },
          properties: { ...feature.properties, housenumber: housenumber === '23' ? '23А' : '23' },
        };
        return Response.json({ features: [neighbour, feature] });
      });
      try {
        const places = await searchPhoton(input);
        expect(exactHouse(places)).toEqual({ lat, lon });
        expect(places[0]?.label).toBe([city, street, housenumber].join(', '));
        expect(request).toHaveBeenCalledTimes(1);
      } finally {
        request.mockRestore();
      }
    },
  );
  it('matches a specific house, not a nearby business, street or similarly named city', () => {
    const feature = (fields: object) => ({
      ...building,
      properties: { ...building.properties, ...fields },
    });
    const features = [
      feature({ housenumber: '5А' }),
      feature({ osm_key: 'shop' }),
      feature({ street: 'Средне-Московская улица' }),
      feature({ city: 'Омск' }),
      null,
      {},
      { ...building, geometry: { type: 'Point', coordinates: [300, -20] } },
    ];
    expect(houses(address, { features })).toEqual([]);
    expect(houses(typo, { features: [building] })).toEqual([]);
    expect(houses(address, undefined)).toEqual([]);
    const data = { features: [...features, building, building] };
    expect(exactHouse(houses(address, data))).toEqual(origin);
    expect(exactHouse(houses('Воронеж, Московский пр-т 5', data))).toEqual(origin);
    expect(
      exactHouse(
        houses('Воронеж, ул.Московская, д.5', {
          features: [feature({ street: 'Московская улица' })],
        }),
      ),
    ).toEqual(origin);
    expect(
      exactHouse(
        houses(address, {
          features: [building, { ...building, geometry: { type: 'Point', coordinates: [39, 52] } }],
        }),
      ),
    ).toBeUndefined();
  });
  it('matches a Cyrillic house suffix, street order, optional street type and regional prefix', () => {
    const house = {
      geometry: { type: 'Point', coordinates: [39.4761357, 52.583635] },
      properties: {
        city: 'Липецк',
        street: 'Ангарская улица',
        housenumber: '23А',
        state: 'Липецкая область',
        osm_key: 'building',
        type: 'house',
      },
    };
    const data = {
      features: [
        house,
        { ...house, properties: { ...house.properties, housenumber: '23' } },
        { ...house, properties: { ...house.properties, osm_key: 'shop' } },
      ],
    };
    for (const text of [
      'г. Липецк, ул. Ангарская, д. 23А',
      'Липецк, Ангарская 23 А',
      'Липецк, Ангарская ул. 23A',
      '398000, Россия, Липецкая обл., г. Липецк, ул.Ангарская, д.23а',
    ]) {
      expect(exactHouse(houses(text, data)), text).toEqual({ lat: 52.583635, lon: 39.4761357 });
    }
    const choices = houses('Ангарская, 23А', data);
    expect(choices).toHaveLength(1);
    expect(exactHouse(choices)).toBeUndefined();
    for (const text of [
      'Липецк, Ангарская 23Б',
      'Липецк, Ангарская 23/А',
      'Липецк, Ангарский проспект, 23А',
      'Омск, Ангарская 23А',
      'Ангарская',
    ]) {
      expect(houses(text, data), text).toHaveLength(0);
    }
  });
  it('offers a single exact-address POI for review only, even if it appears twice', () => {
    const feature = {
      properties: {
        type: 'house',
        city: 'Москва',
        street: 'Тверская улица',
        housenumber: '13',
        osm_key: 'office',
        name: 'Правительство Москвы',
      },
      geometry: { type: 'Point', coordinates: [37.6080742, 55.7612482] },
    };
    const choices = houses('г. Москва, ул.Тверская, д. 13', { features: [feature, feature] });
    expect(choices).toHaveLength(1);
    expect(choices[0]!.label).toContain('Правительство Москвы');
    expect(exactHouse(choices)).toBeUndefined();
  });
  it('accepts house nodes and distinguishes a building from its annex and a street from a lane', () => {
    const p = {
      osm_key: 'place',
      osm_value: 'house',
      type: 'house',
      city: 'Омск',
      street: 'улица Ленина',
      housenumber: '12к2',
    };
    const feature = { ...building, properties: p };
    const data = { features: [feature] };
    expect(exactHouse(houses('Омск, Ленина ул., 12 корп. 2', data))).toEqual(origin);
    expect(houses('Омск, Ленина ул., 12', data)).toEqual([]);
    expect(houses('Омск, Ленина пер., 12к2', data)).toEqual([]);
    const other = {
      ...feature,
      properties: { ...p, street: 'переулок Ленина' },
      geometry: { type: 'Point', coordinates: [37, 54] },
    };
    expect(exactHouse(houses('Омск, Ленина 12к2', { features: [feature, other] }))).toBeUndefined();
    // A point of interest on the lane is not a duplicate of the house on the street.
    const office = { ...other, properties: { ...other.properties, osm_key: 'office' } };
    const choices = houses('Омск, Ленина 12к2', { features: [office, feature] });
    expect(exactHouse(choices)).toBeUndefined();
    expect(choices).toHaveLength(2);
  });
  it('validates pasted latitude and longitude without implicit geocoding', () => {
    expect(parseCoordinates('51.6798068, 39.1841693')).toEqual(origin);
    expect(parseCoordinates(' -20.001  51 ')).toEqual({ lat: -20.001, lon: 51 });
    for (const text of [
      '',
      '91, 48',
      'NaN, 45',
      '51.1, 190',
      '51,2, 39,3',
      '51.5,',
      '12.3 44.5 hello',
    ])
      expect(parseCoordinates(text)).toBeUndefined();
  });
  it('invalidates the entrance, note and offsets together but preserves styling and zoom', () => {
    const settings = localSettings();
    settingsRoute(settings, contactURL, 'PUT', { address, mapOrigin: origin });
    expect(settings.map.district).toEqual({
      address,
      origin,
      x: 0,
      y: 0,
      level: 3,
      marker: 'scissors',
      note: '',
      imageUrl: '',
    });
    expect(settings.contact).not.toHaveProperty('mapOrigin');
    expect(destination(location(settings.map, address)!)).toBe('51.6798068,39.1841693');
    settings.map.district!.x = 7;
    settingsRoute(settings, contactURL, 'PUT', { address, email: 'info@example.org' });
    expect(settings.map.district!.x).toBe(7);
    settingsRoute(settings, contactURL, 'PUT', { address: typo });
    expect(location(settings.map, typo)).toBeUndefined();
    expect(settings.map.district?.origin).toBeUndefined();
    expect(localAddress('Липецк, ул. Пушкина, д. 4')).toBe(true);
    expect(localAddress('г. Липецк, ул. Пушкина 40')).toBe(false);
    expect(localAddress('г. Воронеж, ул. Пушкина 4')).toBe(false);
  });
  it.each([true, false])(
    'repairs stale and previously relabelled rows on read, relabelled=%s',
    (relabelled) => {
      const settings = localSettings();
      settings.contact.address = typo;
      if (relabelled) settings.map.district!.address = typo;
      expect(location(settings.map, typo)).toBeUndefined();
      settingsRoute(settings, new URL('/api/settings', contactURL), 'GET', undefined);
      expect(settings.map.district).toMatchObject({ address: typo, x: 0, y: 0, note: '' });
      expect(location(settings.map, typo)).toBeUndefined();
    },
  );
});
