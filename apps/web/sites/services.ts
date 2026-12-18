import { Service, ServiceCategory } from '@molodost/shared';
import catalogue from '../../api/data/services-from-original.json';
import { HttpError } from './http';
import { checkUrl } from './content';

export type Category = ServiceCategory & { services: Service[] };

const images = new Map([
  ['parikmakherskiy-zal-zhenskie', '/images/women.webp'],
  ['parikmakherskiy-zal-muzhskie', '/images/men.webp'],
  ['nogtevoy-servis', '/images/nails.webp'],
  ['dizayn-vzglyada', '/images/eyes.webp'],
]);

// Stable IDs let the admin edit the first snapshot before any data is persisted.
export function defaultCategories(): Category[] {
  return catalogue.categories.map(({ services, ...category }) => ({
    ...ServiceCategory.parse({
      ...category,
      id: category.slug,
      icon: '',
      imageUrl: images.get(category.slug),
    }),
    services: services.map((item, order) =>
      Service.parse({
        id: `${category.slug}-${order}`,
        categoryId: category.slug,
        name: item.name,
        durationMinutes: item.duration_min,
        priceFrom: item.price_from,
        priceTo: item.price_to,
        order,
      }),
    ),
  }));
}

const categoryInput = ServiceCategory.omit({ id: true }).extend({
  name: ServiceCategory.shape.name.trim().min(1),
  slug: ServiceCategory.shape.slug.regex(
    /^[a-z0-9-]+$/,
    'Допустимы строчные латинские буквы, цифры и дефис',
  ),
  order: ServiceCategory.shape.order.optional(),
});
const serviceInput = Service.omit({ id: true }).extend({
  name: Service.shape.name.trim().min(1),
  categoryId: Service.shape.categoryId.min(1),
  order: Service.shape.order.optional(),
  externalId: Service.shape.id.max(120).nullable().default(null),
});
const serviceOrder = serviceInput.pick({ categoryId: true }).extend({
  orderedIds: Service.shape.id.array().min(1),
});
const categoryOrder = serviceOrder.omit({ categoryId: true });

type Item = { id: string; order: number; name: string };
const byOrder = (a: Item, b: Item) => a.order - b.order || a.name.localeCompare(b.name, 'ru');
const nextOrder = (items: Item[]) => items.reduce((max, item) => Math.max(max, item.order + 1), 0);

function checkPrice({ priceFrom, priceTo }: Service) {
  if (priceFrom != null && priceTo != null && priceTo < priceFrom) {
    throw new HttpError(400, 'invalid_price', 'Цена «до» не может быть ниже цены «от»');
  }
}

function reorder(items: Item[], ids: string[]) {
  // The admin may hide inactive items. Keep their slots and reject stale or mixed IDs.
  const ranked = new Map(ids.map((id, index) => [id, index]));
  const ordered = [...items].sort(byOrder);
  const selected = ordered.filter((item) => ranked.has(item.id));
  if (selected.length !== ids.length || ranked.size !== ids.length) {
    throw new HttpError(400, 'invalid_order', 'Некорректный список для сортировки');
  }
  selected.sort((a, b) => ranked.get(a.id)! - ranked.get(b.id)!);
  const updatedAt = new Date().toISOString();
  let next = 0;
  ordered.forEach((item, order) => {
    const target = ranked.has(item.id) ? selected[next++]! : item;
    if (target.order !== order) Object.assign(target, { order, updatedAt });
  });
  return { ok: true };
}

function publicCategory(category: Category) {
  // Strip admin metadata, including any external IDs, at the public boundary.
  return {
    ...ServiceCategory.parse(category),
    services: category.services
      .filter((s) => s.isActive)
      .sort(byOrder)
      .map((s) => Service.parse(s)),
  };
}

function adminCategories(categories: Category[]) {
  return [...categories].sort(byOrder).map(({ services, ...category }) => ({
    ...category,
    serviceCount: services.length,
  }));
}

function findCategory(categories: Category[], id: string) {
  const category = categories.find((c) => c.id === id);
  if (!category) throw new HttpError(400, 'invalid_category', 'Категория не найдена');
  return category;
}

function checkSlug(categories: Category[], slug?: string, except?: Category) {
  if (slug && categories.some((c) => c !== except && c.slug === slug)) {
    throw new HttpError(409, 'slug_taken', 'Slug уже используется');
  }
}

function checkExternalId(category: Category, item: Service & { externalId?: string | null }) {
  if (item.externalId == null) return;
  const conflict = category.services.some(
    (s) => s.id !== item.id && 'externalId' in s && s.externalId === item.externalId,
  );
  if (conflict)
    throw new HttpError(409, 'external_id_taken', 'Внешний идентификатор уже используется');
}

function newRecord() {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), createdAt: now, updatedAt: now };
}

export function servicesRoute(
  categories: Category[],
  url: URL,
  method: string,
  body: unknown,
  enabled: boolean,
): object {
  const { pathname, searchParams } = url;
  const publicPath = /^\/api\/services(?:\/([^/]+))?$/.exec(pathname);
  if (method === 'GET' && publicPath) {
    if (!enabled) throw new HttpError(404, 'module_disabled', 'Модуль услуг отключён');
    const active = categories.filter((c) => c.isActive && c.services.some((s) => s.isActive));
    if (!publicPath[1]) return { categories: active.sort(byOrder).map(publicCategory) };
    const category = active.find((c) => c.slug === publicPath[1]);
    if (!category) throw new HttpError(404, 'not_found', 'Категория не найдена');
    return { category: publicCategory(category) };
  }

  const admin = '/api/admin/services';
  const cats = admin + '/categories';
  if (pathname === cats && method === 'GET') {
    return { categories: adminCategories(categories) };
  }
  if (pathname === cats && method === 'POST') {
    const fields = categoryInput.parse(body);
    checkUrl(fields.imageUrl, 'media');
    checkSlug(categories, fields.slug);
    const category = {
      ...fields,
      order: fields.order ?? nextOrder(categories),
      ...newRecord(),
      services: [],
    };
    categories.push(category);
    return { category: ServiceCategory.parse(category) };
  }
  if (pathname === cats + '/reorder' && method === 'POST') {
    return reorder(categories, categoryOrder.parse(body).orderedIds);
  }
  const categoryId = /^\/api\/admin\/services\/categories\/([^/]+)$/.exec(pathname)?.[1];
  if (categoryId && (method === 'PATCH' || method === 'DELETE')) {
    const category = categories.find((c) => c.id === categoryId);
    if (!category) throw new HttpError(404, 'not_found', 'Категория не найдена');
    if (method === 'DELETE') {
      categories.splice(categories.indexOf(category), 1);
      return { ok: true, deletedServices: category.services.length };
    }
    const fields = categoryInput.partial().parse(body);
    checkUrl(fields.imageUrl, 'media');
    checkSlug(categories, fields.slug, category);
    Object.assign(category, fields, { updatedAt: new Date().toISOString() });
    return { category: ServiceCategory.parse(category) };
  }

  if (pathname === admin && method === 'GET') {
    const filter = searchParams.get('categoryId');
    const includeInactive = searchParams.get('includeInactive') === 'true';
    const services = categories
      .filter((c) => !filter || c.id === filter)
      .sort(byOrder)
      .flatMap(({ id, name, slug, services }) =>
        services
          .filter((s) => includeInactive || s.isActive)
          .sort(byOrder)
          .map((s) => ({ externalId: null, ...s, category: { id, name, slug } })),
      );
    // Return rows and counts from the same D1 document for the editor.
    return searchParams.get('includeCategories') === 'true'
      ? { services, categories: adminCategories(categories) }
      : { services };
  }
  if (pathname === admin && method === 'POST') {
    const fields = serviceInput.parse(body);
    const category = findCategory(categories, fields.categoryId);
    const item = { ...fields, order: fields.order ?? nextOrder(category.services), ...newRecord() };
    checkPrice(item);
    checkExternalId(category, item);
    category.services.push(item);
    return { service: { id: item.id } };
  }
  if (pathname === admin + '/reorder' && method === 'POST') {
    const { categoryId, orderedIds } = serviceOrder.parse(body);
    return reorder(findCategory(categories, categoryId).services, orderedIds);
  }
  const id = /^\/api\/admin\/services\/([^/]+)$/.exec(pathname)?.[1];
  if (id && (method === 'PATCH' || method === 'DELETE')) {
    const source = categories.find((c) => c.services.some((s) => s.id === id));
    if (!source) throw new HttpError(404, 'not_found', 'Услуга не найдена');
    const index = source.services.findIndex((s) => s.id === id);
    if (method === 'DELETE') {
      source.services.splice(index, 1);
      return { ok: true };
    }
    const fields = serviceInput.partial().parse(body);
    const target = fields.categoryId ? findCategory(categories, fields.categoryId) : source;
    const item = { ...source.services[index]!, ...fields, updatedAt: new Date().toISOString() };
    if (source !== target && fields.order === undefined) item.order = nextOrder(target.services);
    checkPrice(item);
    checkExternalId(target, item);
    if (target === source) source.services[index] = item;
    else {
      source.services.splice(index, 1);
      target.services.push(item);
    }
    return { service: { id } };
  }
  throw new HttpError(404, 'not_found', 'Маршрут не найден');
}
