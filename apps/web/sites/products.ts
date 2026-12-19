import {
  MAX_PRODUCTS,
  ProductDetails,
  ProductImageUrl,
  ProductOptions,
  ProductOrder,
} from '@molodost/shared';
import { listingRoutes } from './listings';
import type { Database } from './storage';

// Check visibility without loading the full catalogue for every product photo.
export async function productMenu(db: Database, imageUrl = '') {
  const row = await db
    .prepare(
      `SELECT json_extract(document, '$.options.title') AS title FROM products
       WHERE section = 'products' AND json_extract(document, '$.options.enabled') = 1
         AND EXISTS (
           SELECT 1 FROM json_each(document, '$.items') AS item
           WHERE json_extract(item.value, '$.archived') = 0
             AND (? = '' OR json_extract(item.value, '$.imageUrl') = ?)
         )`,
    )
    .bind(imageUrl, imageUrl)
    .first<{ title: string }>();
  return row ?? null;
}

export const { route: productsRoute, publicList: publicProducts } = listingRoutes({
  section: 'products',
  limit: MAX_PRODUCTS,
  options: ProductOptions,
  details: ProductDetails,
  order: ProductOrder,
  image: ProductImageUrl,
  menu: productMenu,
  visible: (items) => items.filter((item) => !item.archived),
});

export async function productForShare(db: Database, id: string) {
  return (await publicProducts(db))?.items.find((item) => item.id === id);
}
