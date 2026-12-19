import { canDeleteGalleryWork, hasSection, type TeamMember } from '@molodost/shared';
import type { Env } from './app';
import { HttpError, readJson, json } from './http';
import { acceptInvite, findMember, type Identity } from './team';
import {
  googleChallenge,
  googleClient,
  googleMember,
  googleLogin,
  googleLogout,
} from './team-google';

// Sites supplies verified identity at the hosting boundary. Email only grants
// the pre-existing owner's access. Employees are matched by a stable subject.
function sitesIdentity(request: Request): Identity | null {
  const headers = request.headers;
  const id = headers.get('oai-authenticated-user-id');
  const email = headers.get('oai-authenticated-user-email')?.trim().toLowerCase();
  if (!id || !email) return null;
  let name = headers.get('oai-authenticated-user-full-name') || '';
  if (headers.get('oai-authenticated-user-full-name-encoding') === 'percent-encoded-utf-8') {
    try {
      name = decodeURIComponent(name);
    } catch {
      name = '';
    }
  }
  return {
    id: 'sites:' + id,
    email,
    displayName: name.trim().slice(0, 80) || email.split('@')[0]!,
  };
}

export async function currentMember(request: Request, env: Env, touch = false) {
  const identity = sitesIdentity(request);
  if (identity && identity.email === env.ADMIN_EMAIL?.trim().toLowerCase()) {
    const owner: TeamMember = {
      ...identity,
      role: 'owner',
      isActive: true,
      createdAt: '',
      lastLoginAt: null,
    };
    return { user: owner, provider: 'sites' } as const;
  }
  const google = await googleMember(request, env, touch);
  if (google) return { user: google, provider: 'google' } as const;
  if (!identity) return null;
  const user = await findMember(env, identity, touch);
  return user ? ({ user, provider: 'sites' } as const) : null;
}

const forbidden = () => new HttpError(403, 'forbidden', 'У этого аккаунта нет доступа к разделу.');
export async function authorize(request: Request, env: Env, path: string) {
  const self = path === '/api/admin/auth/me' && request.method === 'GET';
  if (!env.ADMIN_EMAIL?.trim()) throw forbidden();
  const account = await currentMember(
    request,
    env,
    self && !new URL(request.url).searchParams.has('refresh'),
  );
  if (!account) {
    if (sitesIdentity(request)) throw forbidden();
    throw new HttpError(401, 'unauthorized', 'Войдите в аккаунт команды.');
  }
  const section = path.split('/')[3] ?? '';
  const role = account.user.role;
  if (self) return account;
  if (section === 'gallery' && path.endsWith('/permanent') && !canDeleteGalleryWork(role))
    throw forbidden();
  if (section === 'media') {
    if (
      !hasSection(role, 'settings') &&
      !(request.method === 'POST' && path === '/api/admin/media' && hasSection(role, 'blocks'))
    )
      throw forbidden();
  } else if (!hasSection(role, section === 'site' ? 'settings' : section)) throw forbidden();
  return account;
}

export async function teamLoginRoute(request: Request, env: Env, path: string) {
  const identity = sitesIdentity(request);
  if (path === '/api/team/login' && request.method === 'GET')
    return googleChallenge(env, identity?.email);
  if (request.method !== 'POST')
    throw new HttpError(405, 'method_not_allowed', 'Метод не поддерживается');
  if (path === '/api/team/logout') return googleLogout(request, env);
  if (!env.ADMIN_EMAIL?.trim()) throw forbidden();
  if (path === '/api/team/google') {
    if (!googleClient(env)) throw forbidden();
    if (identity && identity.email === env.ADMIN_EMAIL?.trim().toLowerCase())
      throw new HttpError(
        403,
        'owner',
        'Вы уже вошли как владелец. Для входа сотрудника используйте отдельный профиль браузера.',
      );
    return googleLogin(request, env);
  }
  if (path === '/api/team/accept') {
    if (googleClient(env)) throw new HttpError(403, 'google_required', 'Войдите через Google.');
    if (!identity)
      throw new HttpError(401, 'unauthorized', 'Сначала войдите с адресом из приглашения.');
    const data = await readJson(request, 1024);
    if (!data || typeof data !== 'object' || !('token' in data) || typeof data.token !== 'string')
      throw new HttpError(400, 'invalid', 'Откройте ссылку из письма.');
    const user = await acceptInvite(env, identity, data.token);
    return json({ role: user.role });
  }
  throw new HttpError(404, 'not_found', 'Страница не найдена');
}

const sections: Record<string, string> = {
  blocks: 'Главная страница',
  gallery: 'Наши работы',
  site: 'Настройки',
  services: 'Услуги и цены',
  vacancies: 'Вакансии',
  promotions: 'Акции',
  products: 'Товары',
  media: 'Изображения',
};
const actions: Record<string, string> = {
  brand: 'Бренд',
  contact: 'Контакты',
  map: 'Карта',
  cta: 'Онлайн-запись',
  palettes: 'Дизайн',
  visibility: 'Видимость разделов',
  order: 'Порядок',
  reorder: 'Порядок',
  options: 'Параметры модуля',
  categories: 'Категории',
  upload: 'Загрузка файла',
  preview: 'Миниатюра',
};
export function activity(path: string, method: string) {
  const [, , , section = '', part = '', last = ''] = path.split('/');
  const label = sections[section] || 'Сайт';
  if (section === 'gallery' && method === 'DELETE' && path.endsWith('/permanent'))
    return label + ' · Окончательное удаление';
  const action = actions[last] || actions[part];
  const operation =
    method === 'DELETE'
      ? section === 'gallery'
        ? 'В архив'
        : 'Удаление'
      : method === 'POST'
        ? 'Добавление'
        : 'Изменение';
  if (part === 'reorder' || last === 'reorder' || part === 'order')
    return label + ' · Изменён порядок';
  return [label, action, operation].filter(Boolean).join(' · ');
}
