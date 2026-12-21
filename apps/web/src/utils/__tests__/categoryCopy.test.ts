import { expect, it } from 'vitest';
import { addressParts, categoryCopy, localTitle } from '../categoryCopy';
import { canonicalPath } from '../publicRoutes';
import type { ServiceCategorySummary } from '../../types/services';

function category(name: string, ...names: string[]): ServiceCategorySummary {
  return {
    id: '1',
    name,
    description: '',
    icon: '',
    slug: 'catalogue',
    services: names.map((label) => ({
      id: label,
      name: label,
      durationMinutes: 45,
      priceFrom: 890,
      priceTo: 890,
      isPopular: false,
    })),
  };
}
const address = 'г. Липецк, ул. Пушкина, д. 4';

it('uses the city once, normalizes known category paths and leaves media untouched', () => {
  for (const city of ['г.Липецк', 'город Липецк', 'Липецк']) {
    expect(addressParts(city + ', ул. Пушкина, 4')).toEqual({
      city: 'Липецк',
      street: 'ул. Пушкина, 4',
    });
  }
  expect(localTitle('Маникюр в Липецке', address)).toBe('Маникюр в Липецке');
  expect(localTitle('Услуги', 'ул. Пушкина, 4')).toBe('Услуги');
  expect(canonicalPath('/Services/Nail-2/')).toBe('/services/nail-2');
  expect(canonicalPath('/services/Custom/File.JPG')).toBe('/services/Custom/File.JPG');
});

it('follows public services and the admin introduction instead of making stale promises', () => {
  const men = category(
    'Мужские парикмахерские услуги',
    'Стрижка MAN',
    'Стрижка усов/бороды',
    'Камуфляж седины',
  );
  expect(categoryCopy(men, address).intro).toMatch(/барбершопе.*камуфляж/);
  men.services.pop();
  expect(categoryCopy(men, address).intro).not.toContain('камуфляж');
  men.services.pop();
  expect(categoryCopy(men, address).heading).toBe('Мужские стрижки в Липецке');
  expect(categoryCopy(men, address).intro).not.toContain('бороды');
  men.description = 'Описание администратора';
  expect(categoryCopy(men, address).intro).toBe(men.description);
  men.name = 'Другие услуги';
  expect(categoryCopy(men, 'Воронеж, ул. Ленина, 5').heading).toBe('Другие услуги — Воронеж');
});

it('uses actual services for the remaining directions', () => {
  const nails = category(
    'Ногтевой сервис',
    'Маникюр без покрытия',
    'Маникюр с покрытием гель-лак',
    'Педикюр классический/аппаратный',
  );
  expect(categoryCopy(nails, address).heading).toBe('Маникюр и педикюр в Липецке');
  expect(categoryCopy(nails, address).intro).toContain('ногтевой студии');
  nails.services.pop();
  expect(categoryCopy(nails, address).intro).not.toContain('педикюр');
  const women = category(
    'Женские парикмахерские услуги',
    'Стрижка',
    'Окрашивание в один тон',
    'Окрашивание Балаяж/Шатуш/Брондирование/AirTouch',
  );
  expect(categoryCopy(women, address).intro).toContain('AirTouch');
  const eyes = category(
    'Дизайн взгляда',
    'Архитектура бровей',
    'Ламинирование ресниц',
    'Наращивание ресниц',
  );
  expect(categoryCopy(eyes, address).heading).toBe('Брови и ресницы в Липецке');
  expect(categoryCopy(eyes, address).intro).toContain('ламинирование');
});
