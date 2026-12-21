import {
  networkForUrl,
  type InitialPage,
  type Gallery,
  type Promotions,
  type Products,
  type Vacancies,
} from '@molodost/shared';
import type { SeoMetadata } from '../src/types/seo';
import { addressParts } from '../src/utils/categoryCopy';
import { location, destination } from '../src/components/map/geometry';
import { canonicalPath } from '../src/utils/publicRoutes';
import { phoneToTel } from '../src/utils/phone';
import { type Env, handleApi } from './app';
import { defaultSettings } from './content';
import { readSection } from './storage';
import type { Category } from './services';
import {
  categoryPage,
  contactPage,
  escapeHtml,
  galleryPage,
  homePage,
  listingPage,
  renderPage,
  servicesPage,
  type HomeData,
  type Page,
  type Settings,
} from './seo-content';

type PublicData = {
  settings: Settings;
  blocks: HomeData;
  services: { categories: Category[] };
  gallery: Gallery;
  vacancies: Vacancies;
  promotions: Promotions;
  products: Products;
};

// Execute the same public handlers as Vue in-process, never forwarding credentials
// or a path from the request. This keeps publication dates and archive rules in one place.
function publicReader(env: Env, origin: string) {
  return async <K extends keyof PublicData>(key: K): Promise<PublicData[K] | null> => {
    const res = await handleApi(new Request(origin + '/api/' + key), env);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error('Cannot load ' + key);
    return res.json() as Promise<PublicData[K]>;
  };
}

export async function sitemap(env: Env, origin: string) {
  const read = publicReader(env, origin);
  const [site, offers, jobs, products] = await Promise.all([
    read('settings'),
    env.SEARCH_HOLD_LISTINGS ? null : read('promotions'),
    env.SEARCH_HOLD_LISTINGS ? null : read('vacancies'),
    read('products'),
  ]);
  if (!site) throw new Error('Cannot load settings');
  const paths = ['/', '/contacts'];
  if (site.pages.servicesEnabled) {
    const catalogue = await read('services');
    if (catalogue)
      paths.push('/services', ...catalogue.categories.map((c) => '/services/' + c.slug));
  }
  if (site.gallery) paths.push('/gallery');
  const catalogue = products?.items.filter((item) => !item.demo);
  if (catalogue?.length) paths.push('/products', ...catalogue.map((i) => '/products/' + i.id));
  if (offers) paths.push('/promotions', ...offers.items.map((i) => '/promotions/' + i.id));
  if (jobs) paths.push('/vacancies', ...jobs.items.map((i) => '/vacancies/' + i.id));
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    paths.map((p) => '<url><loc>' + escapeHtml(origin + p) + '</loc></url>').join('\n') +
    '\n</urlset>'
  );
}

function absolute(origin: string, url?: string | null) {
  if (!url) return null;
  if (/^\/(?![\\/])/.test(url)) return origin + url;
  return /^https:\/\//i.test(url) ? url : null;
}

function offers(categories: Category[], origin: string) {
  return {
    '@type': 'OfferCatalog',
    name: 'Услуги',
    itemListElement: categories.map((c) => ({
      '@type': 'OfferCatalog',
      name: c.name,
      url: origin + '/services/' + c.slug,
      itemListElement: c.services.map(({ name, priceFrom, priceTo }) => {
        const exact = priceFrom != null && (priceTo == null || priceFrom === priceTo);
        return {
          '@type': 'Offer',
          itemOffered: { '@type': 'Service', name },
          ...(exact
            ? { price: priceFrom, priceCurrency: 'RUB' }
            : priceTo != null
              ? {
                  priceSpecification: {
                    '@type': 'PriceSpecification',
                    priceCurrency: 'RUB',
                    minPrice: priceFrom ?? undefined,
                    maxPrice: priceTo,
                  },
                }
              : {}),
        };
      }),
    })),
  };
}

function salon(site: Settings, origin: string, image: string | null, catalogue?: Category[]) {
  const { contact, brand } = site;
  const wh = contact.workingHours;
  const week = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];
  const days =
    wh.mode === 'daily' ? week.map((_, day) => ({ day, isClosed: false, ...wh.daily })) : wh.weekly;
  const { city, street } = addressParts(contact.address);
  const pin = location(site.map, contact.address);
  const [latitude, longitude] = pin ? destination(pin).split(',').map(Number) : [];
  return {
    '@context': 'https://schema.org',
    '@type': 'BeautySalon',
    '@id': origin + '/#salon',
    url: origin + '/',
    name: brand.name,
    description: site.seo.description || brand.tagline || undefined,
    image: image || undefined,
    logo: absolute(origin, site.logoUrl) || undefined,
    address: {
      '@type': 'PostalAddress',
      addressCountry: 'RU',
      addressLocality: city || undefined,
      streetAddress: street,
    },
    geo: pin ? { '@type': 'GeoCoordinates', latitude, longitude } : undefined,
    hasOfferCatalog: catalogue?.length ? offers(catalogue, origin) : undefined,
    telephone: contact.phones.map((phone) => phoneToTel(phone).slice(4)).filter(Boolean),
    email: contact.email || undefined,
    sameAs: Object.values(contact.socials).filter((url) => networkForUrl(url)),
    openingHoursSpecification: days
      .filter((day) => !day.isClosed)
      .map((day) => ({
        '@type': 'OpeningHoursSpecification',
        dayOfWeek: 'https://schema.org/' + week[day.day],
        opens: day.start,
        closes: day.end,
      })),
  };
}

async function resolvePage(
  path: string,
  site: Settings,
  read: ReturnType<typeof publicReader>,
  origin: string,
  initial?: InitialPage,
): Promise<Page | undefined> {
  if (path === '/') {
    const [data, catalogue] = await Promise.all([
      read('blocks'),
      site.pages.servicesEnabled && site.pages.homeServicesSectionEnabled ? read('services') : null,
    ]);
    if (!data) throw new Error('Cannot load home page');
    if (initial) {
      initial.home = data;
      initial.categories = catalogue?.categories;
    }
    return homePage(site, data, catalogue?.categories ?? [], origin);
  }
  if (path === '/contacts') return contactPage(site);
  const service = /^\/services(?:\/([a-z0-9-]+))?$/.exec(path);
  if (service && site.pages.servicesEnabled) {
    const data = await read('services');
    if (data && initial) initial.categories = data.categories;
    if (!data) return;
    if (!service[1]) return servicesPage(site, data.categories);
    const category = data.categories.find((c) => c.slug === service[1]);
    return category && categoryPage(site, category, origin);
  }
  if (path === '/gallery' && site.gallery) {
    const data = await read('gallery');
    if (data) return galleryPage(site, data);
  }
  const match = /^\/(promotions|vacancies|products)(?:\/([a-f0-9-]{36}))?$/.exec(path);
  if (match) {
    const module = match[1];
    if (module !== 'products' && module !== 'promotions' && module !== 'vacancies') return;
    const list = await read(module);
    if (list) return listingPage(site, '/' + module, list, origin, match[2]);
  }
}

// Return one source of truth for the first document and later SPA navigations.
export async function pageInfo(env: Env, origin: string, pathname: string, includeData = false) {
  const path = canonicalPath(pathname);
  const admin = /^\/admin(?:\/|$)/.test(path);
  const read = publicReader(env, origin);
  const site = admin
    ? (await readSection(env.DB, 'settings', defaultSettings)).data
    : await read('settings');
  if (!site) throw new Error('Cannot load settings');
  const initial: InitialPage | undefined =
    includeData && !admin ? { path, settings: site } : undefined;
  const page = admin ? undefined : await resolvePage(path, site, read, origin, initial);
  const home = path === '/';
  const image = page ? absolute(origin, page.image || site.logoUrl) : null;
  const indexing = env.SEARCH_INDEXING === true;
  const held = env.SEARCH_HOLD_LISTINGS && /^\/(promotions|vacancies)(?:\/|$)/.test(path);
  const verification = indexing && env.GOOGLE_SITE_VERIFICATION;
  const seo: SeoMetadata = {
    siteName: site.brand.name,
    title: admin
      ? site.seo.title || site.brand.name
      : home
        ? page!.title
        : (page?.title ?? 'Страница не найдена') + ' — ' + site.brand.name,
    description: admin
      ? site.seo.description || site.brand.tagline
      : (page?.description || '').replace(/\s+/g, ' ').trim().slice(0, 240),
    canonical: page ? origin + path : null,
    robots:
      indexing && page && !page.demo && !held
        ? 'index, follow, max-image-preview:large'
        : 'noindex, nofollow',
    image,
    structuredData:
      home || path === '/contacts' || page?.catalogue
        ? salon(site, origin, image, page?.catalogue)
        : null,
    siteVerification:
      home && verification && /^[a-zA-Z0-9_-]{10,200}$/.test(verification) ? verification : null,
  };
  return {
    site,
    seo,
    indexing,
    sitesStaging:
      !indexing &&
      env.MEASUREMENT_ENABLED !== true &&
      !env.VPS_PRIVATE_PREVIEW &&
      !env.VPS_GOOGLE_ONLY,
    initial: page ? initial : undefined,
    status: page || admin ? 200 : 404,
    body: () =>
      page
        ? renderPage(page, site, path, origin)
        : admin
          ? ''
          : '<main class="container"><h1>Страница не найдена</h1><a href="/">На главную</a></main>',
  };
}

export function headTags({
  seo: metadata,
  indexing,
  sitesStaging,
}: Awaited<ReturnType<typeof pageInfo>>) {
  const {
    canonical,
    robots,
    title,
    description,
    image,
    siteName,
    structuredData,
    siteVerification,
  } = metadata;
  // A page-level noindex (admin, missing or demo) must not disable the whole SPA.
  const scope = indexing ? '' : ' data-site-noindex';
  const preview = sitesStaging ? ' data-sites-staging' : '';
  const tags = ['<meta name="robots" content="' + robots + '"' + scope + preview + '>'];
  if (siteVerification)
    tags.push('<meta name="google-site-verification" content="' + siteVerification + '">');
  if (canonical) {
    tags.push('<link rel="canonical" href="' + escapeHtml(canonical) + '">');
    for (const [key, value] of Object.entries({
      title,
      description,
      site_name: siteName,
      type: 'website',
      locale: 'ru_RU',
      url: canonical,
      image,
    })) {
      if (value) tags.push('<meta property="og:' + key + '" content="' + escapeHtml(value) + '">');
    }
  }
  // Escaping '<' prevents a free-form address or title from closing the script.
  if (structuredData)
    tags.push(
      '<script type="application/ld+json" id="salon-schema">' +
        JSON.stringify(structuredData).replaceAll('<', '\\u003c') +
        '</script>',
    );
  return tags.join('');
}
