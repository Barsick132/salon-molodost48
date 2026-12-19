import { socialNetworks } from '@molodost/shared';
import {
  actionLabels,
  analyticsToday,
  areaLabels,
  deviceLabels,
  pageLabels,
  sourceLabels,
  type Measurement,
} from '../src/types/analytics';
import type { Env } from './app';
import { currentMember } from './team-access';
import { publicGallery, readGallery } from './gallery';
import { HttpError, json, readJson } from './http';
import { publicPromotions } from './promotions';
import { productForShare } from './products';
import { defaultCategories } from './services';
import { readSection } from './storage';
import { vacancyForShare } from './vacancies';

const uuid = /^[\da-f]{8}-[\da-f]{4}-4[\da-f]{3}-[89ab][\da-f]{3}-[\da-f]{12}$/;
const dimensions = {
  action: actionLabels,
  area: areaLabels,
  page: pageLabels,
  device: deviceLabels,
  source: sourceLabels,
};
const keys = new Set(['id', 'session', 'visitor', 'consent', 'target', ...Object.keys(dimensions)]);
function validMeasurement(body: unknown): body is Measurement {
  if (!body || typeof body !== 'object' || Array.isArray(body)) return false;
  const data = body as Record<string, unknown>;
  return (
    data.consent === true &&
    Object.keys(data).every((key) => keys.has(key)) &&
    [data.id, data.visitor, data.session].every(
      (value) => typeof value === 'string' && uuid.test(value),
    ) &&
    Object.entries(dimensions).every(([key, labels]) => {
      const value = data[key];
      return typeof value === 'string' && Object.hasOwn(labels, value);
    }) &&
    (data.target === undefined ||
      (typeof data.target === 'string' && /^[a-z0-9-]{1,80}$/.test(data.target)))
  );
}

const hour = new Intl.DateTimeFormat('en', {
  timeZone: 'Europe/Moscow',
  hour: 'numeric',
  hourCycle: 'h23',
});

export async function excludeMeasurement(request: Request, env: Env) {
  if (env.MEASUREMENT_ENABLED !== true) return true;
  const headers = request.headers;
  if (
    headers.get('dnt') === '1' ||
    headers.get('sec-gpc') === '1' ||
    /bot\b|spider|crawler|slurp|facebookexternalhit|lighthouse|pagespeed|preview/i.test(
      headers.get('user-agent') ?? '',
    ) ||
    /prefetch|prerender/i.test(headers.get('sec-purpose') ?? headers.get('purpose') ?? '')
  )
    return true;
  try {
    return !!(await currentMember(request, env));
  } catch {
    // Keep the public site available, suppress both counters on identity lookup failures.
    return true;
  }
}

// Resolve both the stable ID and the historical label from published data.
// Neither field may contain arbitrary visitor-supplied values.
interface Target {
  label: string;
  id?: string;
}
async function resolveTarget(
  env: Env,
  { page, action, target, area }: Measurement,
): Promise<Target | undefined> {
  if (action === 'view' && area !== 'content') return;
  if (action === 'navigate')
    return target && Object.hasOwn(pageLabels, target)
      ? { label: pageLabels[target as keyof typeof pageLabels] }
      : undefined;
  if (action === 'social') {
    const network = socialNetworks.find((item) => item.key === target);
    return network && { label: network.label };
  }
  if (action === 'category') {
    if (!target) return;
    const { data } = await readSection(env.DB, 'services', defaultCategories);
    const category = data.find(
      (cat) => cat.id === target && cat.isActive && cat.services.some((s) => s.isActive),
    );
    return category && { id: category.id, label: category.name };
  }
  if (action === 'work') {
    if (!target || !uuid.test(target)) return;
    const gallery = publicGallery(await readGallery(env));
    const item = gallery?.items.find((row) => row.id === target);
    if (!item) return;
    return {
      id: item.id,
      label:
        item.title ||
        item.alt.slice(0, 120) ||
        (item.mime.startsWith('video/') ? 'Видео' : 'Фото') + ' · ' + item.id.slice(0, 6),
    };
  }
  const onDetail = ['view', 'book', 'phone', 'email', 'share', 'apply'].includes(action);
  const isOffer = action === 'promotion' || (page === 'promotion' && onDetail);
  const isJob = action === 'vacancy' || (page === 'vacancy' && onDetail);
  const isProduct = action === 'product' || (page === 'product' && onDetail);
  if (isOffer || isJob || isProduct) {
    if (!target || !uuid.test(target)) return;
    const item = isOffer
      ? (await publicPromotions(env.DB))?.items.find((row) => row.id === target)
      : isProduct
        ? await productForShare(env.DB, target)
        : await vacancyForShare(env.DB, target);
    if (item) return { id: item.id, label: item.title };
    // The card may have expired while open. Common site actions still work,
    // but never credit an unpublished or unknown item or count it as a view.
    if (['header', 'menu', 'footer'].includes(area) && ['book', 'phone', 'email'].includes(action))
      return { label: '' };
    return;
  }
  return target === undefined ? { label: '' } : undefined;
}

async function digest(value: string) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(hash, 0, 16), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
}

export async function recordMeasurement(request: Request, env: Env) {
  const url = new URL(request.url);
  const fetchSite = request.headers.get('sec-fetch-site');
  if (request.headers.get('origin') !== url.origin || (fetchSite && fetchSite !== 'same-origin'))
    throw new HttpError(403, 'origin', 'Запрос с другого сайта запрещён');
  if (await excludeMeasurement(request, env)) return json(undefined);
  if (Number(request.headers.get('content-length')) > 1024)
    throw new HttpError(413, 'too_large', 'Слишком большой запрос');
  const event = await readJson(request, 1024);
  if (!validMeasurement(event))
    throw new HttpError(400, 'invalid_measurement', 'Неверный формат события');
  const now = new Date();
  const time = now.getTime();
  const [visitor, session, id, target] = await Promise.all([
    digest('viewer/' + event.visitor),
    digest('visit/' + event.visitor + '/' + event.session),
    digest('event/' + event.id),
    resolveTarget(env, event),
  ]);
  if (target === undefined) throw new HttpError(400, 'invalid_target', 'Неизвестное действие');
  // Event IDs make retries idempotent. Limit unusually high per-browser
  // activity without assigning an identifier from an IP address or user agent.
  const insert = env.DB.prepare(
    `INSERT OR IGNORE INTO analytics_events
      (id, recorded_at, day, hour, visitor, session, page, action, area, target, target_id, source, device)
      SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE (SELECT COUNT(*) FROM analytics_events WHERE visitor = ? AND recorded_at > ?) < 90`,
  ).bind(
    id,
    time,
    analyticsToday(now),
    Number(hour.format(now)),
    visitor,
    session,
    event.page,
    event.action,
    event.area,
    target.label,
    target.id ?? '',
    event.source,
    event.device,
    visitor,
    time - 60_000,
  );
  if (event.action === 'view') {
    // The widest report spans 90 calendar days plus the preceding 90.
    const oldest = analyticsToday(new Date(time - 179 * 86_400_000));
    const prune = env.DB.prepare(
      'DELETE FROM analytics_events WHERE rowid IN (SELECT rowid FROM analytics_events WHERE day < ? LIMIT 500)',
    ).bind(oldest);
    await env.DB.batch([insert, prune]);
  } else {
    await insert.run();
  }
  return json(undefined);
}
