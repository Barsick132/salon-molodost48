import {
  MAX_VACANCIES,
  VacancyDetails,
  VacancyImageUrl,
  VacancyOptions,
  VacancyOrder,
} from '@molodost/shared';
import { listingRoutes } from './listings';
import type { Database } from './storage';

// Avoid loading full job descriptions into the Worker for navigation and image requests.
export async function vacancyMenu(db: Database, imageUrl = '') {
  const row = await db
    .prepare(
      `SELECT json_extract(document, '$.options.title') AS title FROM vacancies
       WHERE section = 'vacancies' AND json_extract(document, '$.options.enabled') = 1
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

const { route: vacanciesRoute, publicList } = listingRoutes({
  section: 'vacancies',
  limit: MAX_VACANCIES,
  options: VacancyOptions,
  details: VacancyDetails,
  order: VacancyOrder,
  image: VacancyImageUrl,
  menu: vacancyMenu,
  visible: (items) => items.filter((item) => !item.archived),
});

export { vacanciesRoute };

export async function vacancyForShare(db: Database, id: string) {
  return (await publicList(db))?.items.find((item) => item.id === id);
}
