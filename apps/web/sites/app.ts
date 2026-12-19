import { galleryRoute, publicGallery, readGallery } from './gallery';
import { audit, teamRoute } from './team';
import { activity, authorize, teamLoginRoute } from './team-access';
import { analyticsReport } from './analytics-report';
import { backup } from './backup';
import { excludeMeasurement, recordMeasurement } from './measure';
import { searchPhoton } from '../src/components/map/geocode';
import { chooseWorks } from '../src/utils/gallery';
import { settingSections, type Work } from '@molodost/shared';
import {
  ensureModuleSlots,
  blocksRoute,
  defaultBlocks,
  defaultSettings,
  settingsRoute,
} from './content';
import { HttpError, json, readJson } from './http';
import { homeSelection } from './listings';
import { type Bucket, serveMedia, upload } from './media';
import { promotionMenu, promotionsRoute, publicPromotions } from './promotions';
import { productMenu, productsRoute, publicProducts } from './products';
import { defaultCategories, servicesRoute } from './services';
import { vacancyMenu, vacanciesRoute } from './vacancies';
import { type Database, readSection, withSection } from './storage';

export interface Env {
  DB: Database;
  BUCKET: Bucket;
  ADMIN_EMAIL?: string;
  RESEND_API_KEY?: string;
  TEAM_MAIL_FROM?: string;
  GOOGLE_CLIENT_ID?: string;
  VPS_GOOGLE_ONLY?: boolean;
  VPS_PRIVATE_PREVIEW?: boolean;
  // Only the production adapter opts in. A Sites deployment may still have old Google bindings.
  SEARCH_INDEXING?: boolean;
  SEARCH_HOLD_LISTINGS?: boolean;
  MEASUREMENT_ENABLED?: boolean;
  GOOGLE_ANALYTICS_ID?: string;
  GOOGLE_SITE_VERIFICATION?: string;
}

const notFound = () => new HttpError(404, 'not_found', 'Страница не найдена');

async function route(request: Request, env: Env, log: { description?: string }): Promise<Response> {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const read = method === 'GET' || method === 'HEAD';

  if (read && path === '/healthz') return json({ ok: true });
  if (read && path === '/readyz') {
    await env.DB.prepare('SELECT revision FROM content LIMIT 1').first();
    return json({ ok: true });
  }
  if (read && path.startsWith('/media/')) {
    return serveMedia(request, env.BUCKET, path.slice('/media/'.length));
  }

  const admin = path.startsWith('/api/admin/');
  if (method === 'POST' && path === '/api/measure') return recordMeasurement(request, env);
  if (admin) {
    if (method === 'GET' && path === '/api/admin/analytics')
      return json(await analyticsReport(env.DB, url));
    if (method === 'POST' && path === '/api/admin/media') return upload(request, env.BUCKET);
    if (method === 'DELETE' && path.startsWith('/api/admin/media/')) {
      return serveMedia(request, env.BUCKET, path.slice('/api/admin/media/'.length));
    }
  } else if (
    method !== 'GET' &&
    !(
      method === 'HEAD' &&
      /^\/api\/(?:gallery\/files|(?:vacancies|promotions|products)\/images)\//.test(path)
    )
  ) {
    throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');
  }

  if (/^\/api\/(?:admin\/)?gallery(?:\/|$)/.test(path)) return galleryRoute(request, env, admin);
  if (/^\/api\/(?:admin\/)?vacancies(?:\/|$)/.test(path))
    return vacanciesRoute(request, env, admin);
  if (/^\/api\/(?:admin\/)?promotions(?:\/|$)/.test(path))
    return promotionsRoute(request, env, admin);
  if (/^\/api\/(?:admin\/)?products(?:\/|$)/.test(path)) return productsRoute(request, env, admin);
  const body = read ? undefined : await readJson(request);
  if (path === '/api/settings' && method === 'GET') {
    const [settings, gallery, vacancies, promotions, products] = await Promise.all([
      readSection(env.DB, 'settings', defaultSettings),
      readGallery(env),
      vacancyMenu(env.DB),
      promotionMenu(env.DB),
      productMenu(env.DB),
    ]);
    const active = gallery.options.enabled && gallery.items.some((i) => !i.archived);
    const analyticsExcluded = await excludeMeasurement(request, env);
    const googleId = env.GOOGLE_ANALYTICS_ID?.trim();
    return json({
      ...(settingsRoute(settings.data, url, method, body) as object),
      analyticsExcluded,
      googleAnalyticsId:
        !analyticsExcluded && googleId && /^G-[A-Z0-9]{6,20}$/.test(googleId)
          ? googleId
          : undefined,
      gallery: active ? { title: gallery.options.title, inNav: gallery.options.inNav } : null,
      vacancies,
      promotions,
      products,
    });
  }
  if (path === '/api/settings' || /^\/api\/admin\/site(?:\/|$)/.test(path)) {
    return json(
      await withSection(env.DB, 'settings', defaultSettings, !read, (settings, revision) => {
        // Forms are independent. Saving the palette must not invalidate a contact draft.
        const section = settingSections.find((key) => path === '/api/admin/site/' + key);
        if (!section || read) return settingsRoute(settings, url, method, body);
        const versions = (settings.sectionRevisions ??= {});
        const expected = request.headers.get('if-match');
        if (expected !== null && expected !== String(versions[section] ?? 0)) {
          throw new HttpError(
            409,
            'conflict',
            'Раздел изменился в другой вкладке. Скопируйте свои правки и обновите страницу.',
          );
        }
        const expectedMap = request.headers.get('if-map-match');
        if (
          section === 'contact' &&
          expectedMap !== null &&
          expectedMap !== String(versions.map ?? 0)
        )
          throw new HttpError(
            409,
            'conflict',
            'Карта изменена в другой вкладке. Обновите страницу и проверьте адрес.',
          );
        const district = settings.map.district;
        const result = settingsRoute(settings, url, method, body) as object;
        // A move replaces the district in the same atomic settings write.
        const moved = section === 'contact' && district !== settings.map.district;
        if (moved) versions.map = revision + 1;
        versions[section] = revision + 1;
        if (section === 'brand' && body && typeof body === 'object' && 'accentColor' in body)
          versions.palettes = revision + 1;
        return {
          ...result,
          sectionRevision: versions[section],
          ...(moved && { mapRevision: versions.map }),
        };
      }),
    );
  }
  if (path === '/api/blocks' || /^\/api\/admin\/blocks(?:\/|$)/.test(path)) {
    if (!admin && method === 'GET') {
      const [{ data: blocks }, gallery] = await Promise.all([
        readSection(env.DB, 'blocks', defaultBlocks),
        readGallery(env),
      ]);
      ensureModuleSlots(blocks);
      const visible = publicGallery(gallery);
      const works = new Map<string, Work>();
      const includes = (type: 'promotions' | 'products') =>
        blocks.some((b) => b.enabled && b.type === type && b.payload.selection.length);
      const [offers, catalogue] = await Promise.all([
        includes('promotions') ? publicPromotions(env.DB) : null,
        includes('products') ? publicProducts(env.DB) : null,
      ]);
      const promotions = homeSelection(offers);
      const products = homeSelection(catalogue);
      const filtered = blocks.filter((b) => {
        if (!b.enabled) return false;
        if (b.type === 'promotions') return promotions.include(b.payload);
        if (b.type === 'products') return products.include(b.payload);
        if (b.type !== 'gallery') return true;
        if (!visible) return false;
        const selected = chooseWorks(visible.items, b.payload);
        for (const item of selected) works.set(item.id, item);
        b.payload.selection = b.payload.source === 'manual' ? selected.map((i) => i.id) : [];
        return selected.length > 0;
      });
      return json({
        ...(blocksRoute(filtered, url, method, body) as object),
        works: [...works.values()],
        promotions: [...promotions.selected.values()],
        products: [...products.selected.values()],
      });
    }
    return json(
      await withSection(env.DB, 'blocks', defaultBlocks, !read, (blocks, revision) => {
        ensureModuleSlots(blocks);
        if (
          !read &&
          request.headers.has('if-match') &&
          request.headers.get('if-match') !== String(revision)
        )
          throw new HttpError(
            409,
            'conflict',
            'Страница изменилась в другой вкладке. Обновите её перед сохранением.',
          );
        return {
          ...(blocksRoute(blocks, url, method, body) as object),
          revision: read ? revision : revision + 1,
        };
      }),
    );
  }
  if (/^\/api\/(?:admin\/)?services(?:\/|$)/.test(path)) {
    const enabled =
      admin || (await readSection(env.DB, 'settings', defaultSettings)).data.pages.servicesEnabled;
    return json(
      await withSection(env.DB, 'services', defaultCategories, !read, (categories, revision) => {
        if (!read) {
          const expected = request.headers.get('if-match');
          if (expected === null) {
            throw new HttpError(
              428,
              'revision_required',
              'Обновите страницу каталога перед сохранением.',
            );
          }
          if (expected !== String(revision)) {
            throw new HttpError(
              409,
              'conflict',
              'Каталог изменился в другой вкладке. Проверьте актуальные данные.',
            );
          }
        }
        if (
          !read &&
          method === 'PATCH' &&
          body &&
          typeof body === 'object' &&
          'priceFrom' in body &&
          typeof body.priceFrom === 'number'
        ) {
          const id = path.slice('/api/admin/services/'.length);
          const service = categories
            .flatMap((category) => category.services)
            .find((item) => item.id === id);
          if (service && service.priceFrom !== body.priceFrom) {
            const previous = service.priceFrom == null ? 'Без цены' : service.priceFrom + ' ₽';
            log.description =
              'Цена услуги «' + service.name + '» · ' + previous + ' → ' + body.priceFrom + ' ₽';
          }
        }
        const result = servicesRoute(categories, url, method, body, enabled);
        return admin ? { ...result, revision: read ? revision : revision + 1 } : result;
      }),
    );
  }
  throw notFound();
}

export async function handleApi(request: Request, env: Env) {
  try {
    const { origin, pathname: path } = new URL(request.url);
    const write = request.method !== 'GET' && request.method !== 'HEAD';
    const admin = path.startsWith('/api/admin/');
    const login = path.startsWith('/api/team/');
    const account = admin ? await authorize(request, env, path) : null;
    if ((admin || login) && write && request.headers.get('origin') !== origin) {
      throw new HttpError(403, 'origin', 'Запрос с другого сайта запрещён');
    }
    if (login) return await teamLoginRoute(request, env, path);
    if (!account) return await route(request, env, {});
    const { user, provider } = account;
    if (path === '/api/admin/site/backup' || path === '/api/admin/site/backup/media')
      return await backup(request, env, user);
    // Read-only fallback for administrators who cannot reach Photon from
    // their browser. Never proxy an arbitrary URL or forward identity headers.
    if (path === '/api/admin/site/map/search' && request.method === 'POST') {
      const query = await readJson(request, 2048);
      if (
        !query ||
        typeof query !== 'object' ||
        !('address' in query) ||
        typeof query.address !== 'string' ||
        !query.address.trim() ||
        query.address.length > 300
      )
        throw new HttpError(400, 'invalid_address', 'Проверьте адрес салона.');
      try {
        return json(await searchPhoton(query.address, request.signal));
      } catch {
        throw new HttpError(
          503,
          'lookup_unavailable',
          'Сервис поиска адресов временно недоступен.',
        );
      }
    }
    if (path === '/api/admin/auth/me') {
      const { authEpoch: _, ...profile } = user;
      return json({
        ...profile,
        provider,
        galleryTitle: user.role === 'analyst' ? undefined : (await readGallery(env)).options.title,
      });
    }
    if (path === '/api/admin/team' || path.startsWith('/api/admin/team/'))
      return await teamRoute(request, env, user);
    const log: { description?: string } = {};
    const response = await route(request, env, log);
    if (write && response.ok) {
      // A failed auxiliary log write cannot undo an already committed catalogue change.
      try {
        await audit(env, user.email, log.description ?? activity(path, request.method));
      } catch {
        console.error('Team activity log unavailable');
      }
    }
    return response;
  } catch (err) {
    if (err instanceof HttpError) {
      return json({ error: { code: err.code, message: err.message } }, err.status);
    }
    if (err instanceof Error && err.name === 'ZodError') {
      return json({ error: { code: 'invalid', message: 'Проверьте заполнение полей' } }, 400);
    }
    return json({ error: { code: 'internal', message: 'Не удалось выполнить запрос' } }, 500);
  }
}
