import type { Product } from '@molodost/shared';
import { formatPrice } from '../types/services';

export const formatProductPrice = (price: number) =>
  formatPrice({ priceFrom: price, priceTo: null });

export function selectedProducts(items: Product[], selection: string[]) {
  const byId = new Map(items.map((item) => [item.id, item]));
  return selection.flatMap((id) => {
    const item = byId.get(id);
    return item && !item.archived ? [item] : [];
  });
}
