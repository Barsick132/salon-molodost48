import {
  MAX_PROMOTIONS,
  PromotionDetails,
  PromotionImageUrl,
  PromotionOptions,
  PromotionOrder,
  promotionStatus,
  promotionToday,
} from '@molodost/shared';
import { listingRoutes } from './listings';
import type { Database } from './storage';

// Filter in D1 for frequent navigation and image requests. Calendar dates are
// ISO strings with inclusive endpoints, just as in promotionStatus.
export async function promotionMenu(db: Database, imageUrl = '') {
  const today = promotionToday();
  const row = await db
    .prepare(
      `SELECT json_extract(document, '$.options.title') AS title FROM promotions
       WHERE section = 'promotions' AND json_extract(document, '$.options.enabled') = 1
         AND EXISTS (
           SELECT 1 FROM json_each(document, '$.items') AS item
           WHERE json_extract(item.value, '$.archived') = 0
             AND json_extract(item.value, '$.startDate') <= ?
             AND (json_extract(item.value, '$.endDate') = '' OR json_extract(item.value, '$.endDate') >= ?)
             AND (? = '' OR json_extract(item.value, '$.imageUrl') = ?)
         )`,
    )
    .bind(today, today, imageUrl, imageUrl)
    .first<{ title: string }>();
  return row ?? null;
}

export const { route: promotionsRoute, publicList: publicPromotions } = listingRoutes({
  section: 'promotions',
  limit: MAX_PROMOTIONS,
  options: PromotionOptions,
  details: PromotionDetails,
  order: PromotionOrder,
  image: PromotionImageUrl,
  menu: promotionMenu,
  visible: (items) => {
    const today = promotionToday();
    return items.filter((item) => promotionStatus(item, today) === 'active');
  },
});

export async function promotionForShare(db: Database, id?: string) {
  const list = await publicPromotions(db);
  if (!list) return;
  if (!id) {
    return {
      title: list.options.title,
      description: list.options.description,
      imageUrl: list.items.find((item) => item.imageUrl)?.imageUrl,
    };
  }
  const item = list.items.find((entry) => entry.id === id);
  if (!item) return;
  return {
    title: item.title,
    description: [item.badge, item.description].filter(Boolean).join(' · '),
    imageUrl: item.imageUrl,
  };
}
