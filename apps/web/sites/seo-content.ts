// A readable first response for all visitors, including those without scripts.
// Vue replaces this content on mount. Only use the public, filtered DTOs here.
import {
  heroTitle,
  networkForUrl,
  type Gallery,
  type Promotion,
  type Promotions,
  type Vacancies,
  type Vacancy,
  type Work,
} from '@molodost/shared';
import type { BlockBase } from '../src/stores/blocks';
import type { SiteSettings } from '../src/stores/site';
import { formatDuration, formatPrice } from '../src/types/services';
import { chooseWorks, isVideo, workUrl } from '../src/utils/gallery';
import { phoneToTel } from '../src/utils/phone';
import { promotionPeriod, selectedPromotions } from '../src/utils/promotions';
import { applicationLink } from '../src/utils/vacancies';
import type { Category } from './services';

export type Settings = Omit<SiteSettings, 'loaded'>;
export type HomeData = { blocks: BlockBase[]; works: Work[]; promotions: Promotion[] };
export interface Page {
  title: string;
  description: string;
  image?: string;
  body: () => string;
}

export function escapeHtml(value: string) {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

const p = (text?: string) => (text ? '<p>' + escapeHtml(text) + '</p>' : '');
const heading = (text: string) => '<h1>' + escapeHtml(text) + '</h1>';
const section = (title: string | undefined, body: string) =>
  (title ? '<h2>' + escapeHtml(title) + '</h2>' : '') + body;
const link = (url: string, label: string) =>
  '<a href="' + escapeHtml(url) + '">' + escapeHtml(label) + '</a>';
const picture = (url?: string, alt = '') =>
  url ? '<img loading="lazy" src="' + escapeHtml(url) + '" alt="' + escapeHtml(alt) + '">' : '';
const join = (...items: (string | undefined)[]) => items.filter(Boolean).join(' · ');

function booking(site: Settings) {
  const { url, label } = site.cta;
  if (!label || !/^(?:https:\/\/|tel:|mailto:|\/(?![\\/]))/i.test(url)) return '';
  if (!site.pages.servicesEnabled && /^\/services(?:[/?#]|$)/.test(url)) return '';
  if (!site.gallery && /^\/gallery(?:[/?#]|$)/.test(url)) return '';
  return link(url, label);
}

function contacts({ contact }: Settings) {
  const profiles = Object.values(contact.socials).map((url) => {
    const network = networkForUrl(url);
    return network ? link(url, network.label) : '';
  });
  return (
    p(contact.address) +
    p(contact.workingHoursDisplay) +
    [
      ...contact.phones.map((phone) => link(phoneToTel(phone), phone)),
      contact.email && link('mailto:' + contact.email, contact.email),
      ...profiles,
    ]
      .filter(Boolean)
      .join(' · ')
  );
}

export function renderPage(page: Page, site: Settings, path: string) {
  const links = [
    link('/', site.brand.name),
    site.pages.servicesEnabled && link('/services', 'Услуги'),
    site.promotions && link('/promotions', site.promotions.title),
    site.gallery?.inNav && link('/gallery', site.gallery.title),
    site.vacancies && link('/vacancies', site.vacancies.title),
    link('/contacts', 'Контакты'),
    site.cta.showInToolbar && booking(site),
  ].filter(Boolean);
  return (
    '<div class="container initial-page"><nav>' +
    links.join(' ') +
    '</nav><main>' +
    page.body() +
    '</main>' +
    (path === '/contacts' ? '' : '<footer>' + contacts(site) + '</footer>') +
    '</div>'
  );
}

export function contactPage(site: Settings): Page {
  const { contact } = site;
  return {
    title: 'Контакты',
    description: join(
      site.brand.name,
      contact.address,
      contact.workingHoursDisplay,
      contact.phones[0],
    ),
    body: () => heading('Контакты') + contacts(site),
  };
}

function itemLinks(path: string, items: (Promotion | Vacancy)[]) {
  return items.map((item) => '<p>' + link(path + '/' + item.id, item.title) + '</p>').join('');
}

export function homePage(site: Settings, data: HomeData, categories: Category[]): Page {
  const { blocks } = data;
  const hero = blocks.find((b) => b.type === 'hero');
  return {
    title: site.seo.title || site.brand.name,
    description: site.seo.description || site.brand.tagline,
    image: hero?.payload.imageUrl,
    body: () =>
      (hero ? '' : heading(site.brand.name)) +
      blocks
        .map((b) => {
          switch (b.type) {
            case 'hero': {
              const title = heroTitle(b.payload, site.brand.name);
              return (
                p(b.payload.eyebrow) +
                (hero === b ? heading(title) : section(title, '')) +
                p(b.payload.lead) +
                (site.cta.showInHero ? booking(site) : '') +
                picture(b.payload.imageUrl)
              );
            }
            case 'catalogue':
              return categories.length
                ? section(
                    site.servicesSection.title,
                    p(site.servicesSection.description) +
                      categories.map((c) => link('/services#cat-' + c.slug, c.name)).join(' · '),
                  )
                : '';
            case 'faq':
              return section(
                b.payload.title,
                b.payload.items
                  .map(
                    (i) =>
                      '<details><summary>' +
                      escapeHtml(i.question) +
                      '</summary>' +
                      p(i.answer) +
                      '</details>',
                  )
                  .join(''),
              );
            case 'advantages':
              return section(
                b.payload.title,
                p(b.payload.description) +
                  b.payload.items.map((i) => p(join(i.title, i.description))).join(''),
              );
            case 'stats':
              return b.payload.items.map((i) => p(i.value + ' ' + i.label)).join('');
            case 'cta-strip':
              return section(
                b.payload.title,
                p(b.payload.lead) + (site.cta.showInCtaStripBlock ? booking(site) : ''),
              );
            case 'promotions':
              return section(
                b.payload.title || site.promotions?.title,
                p(b.payload.description) +
                  itemLinks(
                    '/promotions',
                    selectedPromotions(data.promotions, b.payload.selection, 'public'),
                  ),
              );
            case 'gallery':
              return section(
                b.payload.title || site.gallery?.title,
                p(b.payload.description) +
                  works(chooseWorks(data.works, b.payload), b.payload) +
                  (b.payload.showLink ? link('/gallery', 'Все работы') : ''),
              );
          }
        })
        .join(''),
  };
}

export function servicesPage(site: Settings, categories: Category[]): Page {
  const title = site.servicesSection.title || 'Услуги и цены';
  return {
    title,
    description:
      site.servicesSection.description ||
      join(title, site.brand.name, site.contact.address, categories.map((c) => c.name).join(', ')),
    image: categories.find((c) => c.imageUrl)?.imageUrl,
    body: () =>
      heading(title) +
      categories
        .map(
          (c) =>
            '<section id="cat-' +
            escapeHtml(c.slug) +
            '">' +
            section(
              c.name,
              p(c.description) +
                c.services
                  .map((s) => p(join(s.name, formatDuration(s), formatPrice(s))) + p(s.description))
                  .join(''),
            ) +
            '</section>',
        )
        .join(''),
  };
}

function works(items: Work[], options: { showTitles: boolean; showDescriptions: boolean }) {
  return items
    .map(
      (item) =>
        '<figure>' +
        (isVideo(item) && !item.thumbnail ? '' : picture(workUrl(item, false, true), item.alt)) +
        '<figcaption>' +
        p(options.showTitles ? item.title : '') +
        p(options.showDescriptions ? item.description : '') +
        '</figcaption></figure>',
    )
    .join('');
}

export function galleryPage(site: Settings, gallery: Gallery): Page {
  const { items, options } = gallery;
  const first = items.find((item) => !isVideo(item) || item.thumbnail);
  return {
    title: options.title,
    description: options.description || join(options.title, site.brand.name, site.contact.address),
    image: first && workUrl(first, false, true),
    body: () =>
      heading(options.title) + p(options.description) + works(items.slice(0, 18), options),
  };
}

export function listingPage(
  site: Settings,
  path: string,
  list: Vacancies | Promotions,
  id?: string,
): Page | undefined {
  const { options, items } = list;
  if (!id)
    return {
      title: options.title,
      description:
        options.description ||
        join(options.title, site.brand.name, items.map((i) => i.title).join(', ')),
      image: items.find((i) => i.imageUrl)?.imageUrl,
      body: () => heading(options.title) + p(options.description) + itemLinks(path, items),
    };
  const item = items.find((i) => i.id === id);
  if (!item) return;
  const facts =
    'salary' in item
      ? join(item.salary, item.schedule, item.experience)
      : join(item.badge, promotionPeriod(item));
  return {
    title: item.title,
    description: join(facts, item.description),
    image: item.imageUrl,
    body: () => {
      const story =
        heading(item.title) +
        p(facts) +
        picture(item.imageUrl, item.alt) +
        p(item.description) +
        (item.conditions ? section('Условия', p(item.conditions)) : '');
      if ('badge' in item) return story + booking(site);
      const apply = applicationLink(item, site.contact);
      return (
        story +
        (item.responsibilities ? section('Обязанности', p(item.responsibilities)) : '') +
        (item.requirements ? section('Требования', p(item.requirements)) : '') +
        (apply ? link(apply.href, 'Откликнуться') : '')
      );
    },
  };
}
