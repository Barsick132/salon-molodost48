import type { PublicSettings } from '@molodost/shared';

type Visibility = Pick<
  PublicSettings,
  'pages' | 'gallery' | 'products' | 'promotions' | 'vacancies'
>;

// Normalize known public routes only. Never rewrite media, admin or custom paths.
export function canonicalPath(path: string) {
  return /^\/(?:(?:contacts|gallery|services(?:\/[a-z0-9-]+)?)|(?:products|promotions|vacancies)(?:\/[a-f0-9-]{36})?)\/?$/i.test(
    path,
  )
    ? path.replace(/\/$/, '').toLowerCase()
    : path;
}
export function publicNavigation(site: Visibility, homeLabel = 'Главная') {
  return [
    { to: '/', label: homeLabel },
    ...(site.pages.servicesEnabled ? [{ to: '/services', label: 'Услуги' }] : []),
    ...(site.products ? [{ to: '/products', label: site.products.title }] : []),
    ...(site.promotions ? [{ to: '/promotions', label: site.promotions.title }] : []),
    ...(site.gallery?.inNav ? [{ to: '/gallery', label: site.gallery.title }] : []),
    ...(site.vacancies ? [{ to: '/vacancies', label: site.vacancies.title }] : []),
    { to: '/contacts', label: 'Контакты' },
  ];
}

export function availableLink(href: string, site: Visibility, origin: string) {
  if (!href || href === '#') return false;
  let url: URL;
  try {
    url = new URL(href, origin);
  } catch {
    return false;
  }
  if (url.origin !== origin) return ['https:', 'tel:', 'mailto:'].includes(url.protocol);
  // A gallery hidden from navigation can still be linked to directly.
  switch (url.pathname.split('/')[1]?.toLowerCase()) {
    case 'services':
      return site.pages.servicesEnabled;
    case 'gallery':
      return !!site.gallery;
    case 'promotions':
      return !!site.promotions;
    case 'products':
      return !!site.products;
    case 'vacancies':
      return !!site.vacancies;
    default:
      return true;
  }
}
