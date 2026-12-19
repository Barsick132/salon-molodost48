import { expect, it, describe } from 'vitest';
import { houses, exactHouse, parseCoordinates } from '@/components/map/geocode';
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
