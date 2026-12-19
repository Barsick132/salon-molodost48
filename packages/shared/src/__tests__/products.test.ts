import { describe, expect, it } from 'vitest';
import {
  MAX_HOME_PRODUCTS,
  MAX_PRODUCTS,
  ProductBlock,
  ProductDetails,
  ProductOptions,
  ProductOrder,
} from '../index.js';

const product = { title: 'Масло для волос', description: 'Для блеска', price: 1990 };
const id = 'ecafd0fa-dac7-4cca-8479-f994fca33568';
const second = '25013643-6acd-45ac-a804-aaeb6ef12ec6';

describe('products', () => {
  it('requires explicit activation and selection, keeps new entries out of the archive', () => {
    expect(ProductOptions.parse({})).toEqual({ enabled: false, title: 'Товары', description: '' });
    expect(ProductOptions.safeParse({ title: '  ' }).success).toBe(false);
    expect(ProductBlock.parse({})).toEqual({
      title: '',
      description: '',
      showLink: true,
      selection: [],
    });
    expect(ProductDetails.parse({ ...product, title: ' Масло для волос ' })).toEqual({
      ...product,
      brand: '',
      category: '',
      volume: '',
      badge: '',
      usage: '',
      serviceCategoryId: '',
      imageUrl: '',
      photoFocus: 'center',
      alt: '',
      demo: false,
      archived: false,
    });
  });

  it('keeps the order of selected products and validates identifiers and limits', () => {
    const ids = [second, id];
    expect(ProductOrder.parse({ ids }).ids).toEqual(ids);
    expect(ProductOrder.safeParse({ ids: Array(MAX_PRODUCTS + 1).fill(id) }).success).toBe(false);
    expect(ProductBlock.parse({ selection: [id, second] }).selection).toEqual([id, second]);
    for (const selection of [
      [id, id],
      ['invalid'],
      Array.from({ length: MAX_HOME_PRODUCTS + 1 }, () => crypto.randomUUID()),
    ]) {
      expect(ProductBlock.safeParse({ selection }).success).toBe(false);
    }
  });

  it('allows links to both original and newly created service categories', () => {
    for (const serviceCategoryId of ['nogtevoy-servis', second]) {
      const entry = {
        ...product,
        demo: true,
        serviceCategoryId,
        brand: 'Молодость',
        volume: '50 мл',
      };
      expect(ProductDetails.parse(entry)).toMatchObject(entry);
    }
  });

  it.each([
    { title: ' ' },
    { description: '\n' },
    { price: 0 },
    { price: -1 },
    { price: 1.5 },
    { price: 10_000_000 },
    { price: '990' },
    { price: undefined },
    { demo: 'false' },
    { category: 'а'.repeat(61) },
    { serviceCategoryId: '../' },
    { imageUrl: '/api/promotions/images/' + id + '.webp' },
    { imageUrl: '/api/admin/products/images/' + id + '.png' },
    { imageUrl: '/api/products/images/' + id + '.svg' },
    { photoFocus: 'outside' },
    { id },
  ])('rejects invalid product fields %o', (fields) => {
    expect(ProductDetails.safeParse({ ...product, ...fields }).success).toBe(false);
  });

  it.each(['webp', 'jpg', 'png'])('accepts only scoped %s uploads', (ext) => {
    const imageUrl = '/api/products/images/' + id + '.' + ext;
    expect(ProductDetails.parse({ ...product, imageUrl }).imageUrl).toBe(imageUrl);
  });
});
