/**
 * Shared test fixture for the public SiteSettings payload.
 *
 * Several test files (HomePage, SiteHeader, ServicesPage, blocks
 * tests, store tests) need to seed a full SiteSettings object. The
 * fields and shape drift over time (we added servicesPhone, then
 * workingHoursDisplay, then servicesSection, …) which forced
 * touching every fixture on every new field. This module is the
 * single source of truth — every test that needs site settings
 * imports `makeTestSiteSettings()` and overrides only the fields
 * it actually cares about.
 */
import type { SiteSettings } from '@/stores/site';
import { DEFAULT_WORKING_HOURS, resolvePalettes } from '@molodost/shared';

/**
 * Sensible default for a test site settings object. Everything is
 * set to a value that renders the page without errors: a public
 * brand, an empty address/phone list, services enabled, the
 * historical "Ежедневно 10:00–20:00" hours, the canonical CTA
 * pointing at dikidi, accent rose.
 *
 * `overrides` is deep-merged one level deep — so passing
 * `{ cta: { showInHero: false } }` keeps the rest of the CTA shape
 * (url, label, showInToolbar, showInFooter) intact. Two-level
 * merges (e.g. { contact: { socials: { vk: '...' } } }) are NOT
 * supported and overwrite the whole `socials` object.
 */
export function makeTestSiteSettings(
  overrides: Partial<SiteSettings> = {},
): SiteSettings {
  const defaults: SiteSettings = {
    loaded: true,
    brand: { name: 'Молодость', tagline: 'Салон красоты бизнес-класса' },
    contact: {
      address: 'г. Липецк, ул. Пушкина 4',
      phones: ['8 (904) 219-19-99'],
      servicesPhone: '',
      email: 'support@molodost48.ru',
      workingHours: DEFAULT_WORKING_HOURS,
      workingHoursDisplay: 'Ежедневно 10:00–20:00',
      socials: {},
    },
    map: { provider: 'yandex', iframeUrl: null, zoom: 15, hidden: false },
    cta: {
      label: 'Записаться онлайн',
      url: 'https://dikidi.ru/#widget=212727',
      showInToolbar: true,
      showInHero: true,
      showInCtaStripBlock: true,
      showInFooter: true,
    },
    pages: {
      servicesEnabled: true,
      homeServicesSectionEnabled: true,
      servicesInNavEnabled: true,
    },
    servicesSection: {
      subtitle: 'Услуги',
      title: 'Полный спектр.',
      description: 'Демо описание блока услуг.',
    },
    seo: { title: '', description: '' },
    accentColor: '#E11D48',
    palettes: resolvePalettes({ accentColor: '#E11D48' }),
    logoUrl: null,
    faviconUrl: null,
  };
  // Deep-merge one level: a test that wants to flip one CTA flag
  // doesn't have to re-state url, label, etc. — the spread would
  // otherwise replace the whole `cta` object.
  return {
    ...defaults,
    ...overrides,
    contact:        { ...defaults.contact,        ...(overrides.contact        || {}) },
    map:            { ...defaults.map,            ...(overrides.map            || {}) },
    cta:            { ...defaults.cta,            ...(overrides.cta            || {}) },
    pages:          { ...defaults.pages,          ...(overrides.pages          || {}) },
    servicesSection:{ ...defaults.servicesSection,...(overrides.servicesSection|| {}) },
    seo:            { ...defaults.seo,            ...(overrides.seo            || {}) },
  } as SiteSettings;
}

/**
 * Smaller variant for tests that only need a site settings shell
 * (no real content). Used by header/footer/sidebar tests that
 * just need the store to be present and not throw.
 */
export function makeEmptyTestSiteSettings(): SiteSettings {
  return makeTestSiteSettings({
    brand: { name: 'Молодость', tagline: '' },
    contact: {
      address: '',
      phones: [],
      servicesPhone: '',
      email: '',
      workingHours: DEFAULT_WORKING_HOURS,
      workingHoursDisplay: '',
      socials: {},
    },
    servicesSection: { subtitle: '', title: '', description: '' },
  });
}
