import { expect, it } from 'vitest';
import { PromotionDetails } from '@molodost/shared';
import { promotionPeriod, selectedPromotions } from '../promotions';

it('formats inclusive salon dates independently of display timezone', () => {
  const day = '2028-02-29';
  const period = (startDate = '', endDate = '') => promotionPeriod({ startDate, endDate });
  expect(period()).toBe('');
  expect(period(day)).toMatch(/^С 29 февраля 2028/);
  expect(period('', day)).toMatch(/^По 29 февраля 2028/);
  expect(period(day, day)).toMatch(/^29 февраля 2028[^0-9]*$/);
  expect(period(day, '2028-03-01')).toMatch(/^С 29 февраля 2028.* по 1 марта 2028/);
});

it('preserves selected order independently of the list and previews upcoming offers only in the editor', () => {
  const base = PromotionDetails.parse({ title: 'День красоты', description: 'Уход' });
  const items = [
    { ...base, id: 'other' },
    { ...base, id: 'first' },
    { ...base, id: 'second' },
    { ...base, id: 'future', startDate: '9999-12-31' },
    { ...base, id: 'past', endDate: '2000-01-01' },
    { ...base, id: 'archive', archived: true },
  ];
  const selection = ['second', 'missing', 'future', 'past', 'archive', 'first'];
  expect(selectedPromotions(items, [], 'editor')).toEqual([]);
  expect(selectedPromotions(items, selection, 'page').map((item) => item.id)).toEqual([
    'second',
    'first',
  ]);
  expect(selectedPromotions(items, selection, 'editor').map((item) => item.id)).toEqual([
    'second',
    'future',
    'first',
  ]);
  expect(selectedPromotions(items.slice(0, 3), selection, 'public').map((item) => item.id)).toEqual(
    ['second', 'first'],
  );
});
