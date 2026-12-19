import { expect, it } from 'vitest';
import { ProductDetails } from '@molodost/shared';
import { formatProductPrice, selectedProducts } from '../products';

it('uses the same ruble formatting as the service catalogue', () => {
  expect(formatProductPrice(2490)).toMatch(/^2\s490 ₽$/);
});

it('keeps the homepage order on archive and restore, skipping absent and unselected products', () => {
  const base = ProductDetails.parse({ title: 'Крем', description: 'Для рук', price: 500 });
  const items = [
    { ...base, id: 'regular' },
    { ...base, id: 'archived', archived: true },
    { ...base, id: 'demo', demo: true },
    { ...base, id: 'other' },
  ];
  const selected = ['demo', 'missing', 'archived', 'regular'];
  expect(selectedProducts(items, [])).toEqual([]);
  expect(selectedProducts(items, selected).map((item) => item.id)).toEqual(['demo', 'regular']);
  items[1]!.archived = false;
  expect(selectedProducts(items, selected).map((item) => item.id)).toEqual([
    'demo',
    'archived',
    'regular',
  ]);
});
