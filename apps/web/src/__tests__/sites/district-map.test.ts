import { describe, it, expect } from 'vitest';
import {
  defaultDistrict,
  destination,
  location,
  scales,
  viewport,
} from '@/components/map/geometry';
import { mapEmbedUrl } from '@/stores/site';
import { defaultSettings, settingsRoute } from '../../../sites/content';

describe('карта салона', () => {
  const mapUrl = new URL('https://salon.test/api/admin/site/map');
  it('keeps the confirmed point only for the same address and supports previous providers', () => {
    const settings = defaultSettings();
    const district = defaultDistrict(settings.contact.address);
    const save = (value: unknown) => settingsRoute(settings, mapUrl, 'PUT', value);
    expect(location(settings.map, district.address)).toBeUndefined();
    expect(() => save({ provider: 'salon' })).toThrow();
    save({ provider: 'salon', district });
    expect(location(settings.map, district.address)).toEqual(district);
    expect(mapEmbedUrl(settings.map, district.address)).toBe('');
    save({ provider: 'hidden' });
    expect(location(settings.map, district.address)).toBeUndefined();
    save({ provider: 'yandex' });
    expect(mapEmbedUrl(settings.map, district.address)).toContain('yandex.ru');
    save({ provider: 'salon' });
    expect(location(settings.map, district.address)).toEqual(district);
    const address = 'Липецк, другой адрес';
    settingsRoute(settings, new URL('/api/admin/site/contact', mapUrl), 'PUT', { address });
    expect(location(settings.map, address)).toBeUndefined();
    expect(() => save({ provider: 'salon', district })).toThrow();
    // A legacy client cannot just put a new address on an unchanged local point.
    expect(() => save({ provider: 'salon', district: { ...district, address } })).toThrow();
    save({ provider: 'salon', district: { ...district, address, origin: { lat: 51, lon: 39 } } });
    expect(location(settings.map, address)?.address).toBe(address);
  });

  it('rejects out-of-range pins, missing images and remote marker sources without partial writes', () => {
    const settings = defaultSettings();
    const district = defaultDistrict(settings.contact.address);
    const write = (fields: object) =>
      settingsRoute(settings, mapUrl, 'PUT', {
        provider: 'salon',
        district: { ...district, ...fields },
      });
    for (const fields of [
      { origin: { lat: 86, lon: 1 } },
      { origin: { lat: 51, lon: -181 } },
      { origin: { lat: 51 } },
      { x: 651 },
      { y: -541 },
      { level: 5 },
      { x: 0.5 },
      { marker: 'image' },
      { marker: 'bad' },
      { imageUrl: 'https://example.org/pin.png' },
      { imageUrl: '/media/../asset.svg' },
      { note: 'x'.repeat(101) },
    ]) {
      expect(() => write(fields)).toThrow();
      expect(settings.map.provider).toBe('yandex');
    }
    write({ marker: 'image', imageUrl: '/media/user-pin.svg' });
    expect(settings.map.district?.imageUrl).toBe('/media/user-pin.svg');
  });
  it('uses the real building center and inverts marker clicks at every scale and aspect ratio', () => {
    expect(destination({ x: 0, y: 0 })).toBe('52.6019331,39.5806405');
    expect(destination({ x: 10, y: -10 })).toBe('52.6020230,39.5807881');
    for (const [w, h] of [
      [280, 368],
      [810, 390],
      [1560, 580],
    ] as const)
      for (const step of scales.keys()) {
        const pin = { x: -65, y: 31 };
        const view = viewport(w, h, step, pin);
        const { x, y } = view.screen(pin);
        expect(view.point(x, y)).toEqual(pin);
        expect(viewport(w, h, step, { x: 4500, y: -3500 }).point(w, 0)).toEqual({
          x: 875,
          y: -745,
        });
      }
  });
});
