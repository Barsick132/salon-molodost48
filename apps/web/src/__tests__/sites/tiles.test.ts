import { afterEach, expect, it, vi } from 'vitest';
import { enableAutoUnmount, mount } from '@vue/test-utils';
import { defaultDistrict, destination, scales, viewport } from '@/components/map/geometry';
import SalonMap from '@/components/map/SalonMap.vue';

enableAutoUnmount(afterEach);
vi.mock('@vueuse/core', async () => {
  const { ref } = await import('vue');
  return {
    useElementSize: () => ({ width: ref(640), height: ref(480) }),
    useElementVisibility: () => ref(true),
  };
});

const origin = { lat: 51.67, lon: 39.2 };
const house = { x: 0, y: 0 };
const centerTile = 'https://tile.openstreetmap.org/17/79808/43489.png';
const config = defaultDistrict('Воронеж, Тестовая, 5', undefined, origin);

it('aligns the OSM tile, click and route with the saved house and metre offsets', () => {
  expect(destination(config)).toBe('51.6700000,39.2000000');
  expect(viewport(640, 480, 2, house, origin).tiles).toContainEqual({
    x: 320 - 73,
    y: 240 - 128,
    url: centerTile,
  });
  const shifted = { x: 10, y: -10 };
  const [lat, lon] = destination({ ...shifted, origin })
    .split(',')
    .map(Number);
  expect(lat).toBeCloseTo(51.6700898, 6);
  expect(lon).toBeCloseTo(39.2001447, 6);
  for (const level of scales.keys()) {
    const view = viewport(375, 400, level, house, origin);
    const { x, y } = view.screen(shifted);
    expect(view.point(x, y)).toEqual(shifted);
    expect(view.tiles.every((t) => t.x < 375 && t.y < 400 && t.x > -256 && t.y > -256)).toBe(true);
  }
  expect(viewport(0, 0, 2, house, origin).tiles).toEqual([]);
  expect(viewport(375, 400, 2, house).tiles).toEqual([]);
});

it('keeps tile indexes and marker longitudes valid across the antimeridian', () => {
  const edge = { lat: 85, lon: 180 };
  const { tiles } = viewport(512, 512, 2, house, edge);
  expect(tiles.some((t) => t.url.includes('/0/'))).toBe(true);
  expect(tiles.some((t) => t.url.includes('/16383/'))).toBe(true);
  expect(destination({ origin: edge, x: 1, y: 0 }).split(',')[1]).toMatch(/^-179\./);
});

it('shows no stale streets or floating marker during loading, failure and recovery', async () => {
  const map = mount(SalonMap, { props: { config, brand: 'Молодость' } });
  const center = () => map.get('img[src="' + centerTile + '"]');
  expect(map.text()).not.toContain('Пушкина');
  expect(map.find('.marker').exists()).toBe(false);
  expect(center().attributes('referrerpolicy')).toBe('origin');
  await center().trigger('load');
  await map.get('.marker').trigger('click');
  expect(map.emitted('route')).toHaveLength(1);
  await map.get('img.tile').trigger('error');
  expect(map.get('.map-error').text()).toContain(config.address);
  expect(map.find('.marker').exists()).toBe(false);
  await map.get('.map-error button').trigger('click');
  expect(map.find('.marker').exists()).toBe(false);
  await center().trigger('load');
  expect(map.find('.marker').exists()).toBe(true);
  await map.setProps({ config: { ...config, origin: { lat: 55.8, lon: 37.6 } } });
  expect(map.find('.marker').exists()).toBe(false);
  expect(map.find('img[src="' + centerTile + '"]').exists()).toBe(false);
});

it('abandons a stalled tile request without carrying its timer over to a new view', async () => {
  vi.useFakeTimers();
  try {
    const map = mount(SalonMap, { props: { config, brand: 'Молодость' } });
    await map.get('[aria-label="Приблизить"]').trigger('click');
    await vi.advanceTimersByTimeAsync(12000);
    await map.get('[aria-label="Отдалить"]').trigger('click');
    await vi.advanceTimersByTimeAsync(5000);
    expect(map.find('.map-error').exists()).toBe(false);
    await vi.advanceTimersByTimeAsync(10000);
    expect(map.find('.map-error').exists()).toBe(true);
    await map.get('.map-error button').trigger('click');
    for (const img of map.findAll('img.tile')) await img.trigger('load');
    await vi.advanceTimersByTimeAsync(20000);
    expect(map.find('.marker').exists()).toBe(true);
  } finally {
    vi.useRealTimers();
  }
});
