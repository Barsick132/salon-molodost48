/**
 * Site settings store — public-side mirror of /api/settings.
 *
 * Single source of truth for:
 *  - brand (name, tagline)
 *  - contact (address, phones, email, workingHours, socials)
 *  - map (provider, iframeUrl, zoom, hidden)
 *  - cta (label, url, showIn*)
 *  - page & section visibility flags
 *  - seo meta
 *
 * Loaded on app boot and refreshed after successful saves.
 */

import { defineStore } from 'pinia';
import { ref } from 'vue';
import { api } from '@/api/client';
import {
  DEFAULT_DIKIDI_URL,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_PALETTES,
  resolvePalettes,
  DEFAULT_ADDRESS,
  DEFAULT_WORKING_HOURS,
  DEFAULT_SITE_SETTINGS,
  formatWorkingHours,
} from '@molodost/shared';

import type { PublicSettings, SiteMap } from '@molodost/shared';
export type { SiteContact, SiteMap, SiteCta, SiteVisibility } from '@molodost/shared';
export type SiteSettings = PublicSettings & { loaded: boolean };

const DEFAULTS: SiteSettings = {
  brand: { name: DEFAULT_BRAND_NAME, tagline: DEFAULT_BRAND_TAGLINE },
  contact: {
    address: DEFAULT_ADDRESS,
    phones: [],
    // Empty default — the public ServicesPage falls back to the
    // first phone when nothing is picked. The SettingsPage admin
    // form sets this explicitly via the "Для записи на услуги" radio.
    servicesPhone: '',
    email: '',
    // Historical default: "10:00-20:00 daily". The admin form
    // replaces this on first save; until then the public site
    // renders the same string the operator used to type by hand.
    workingHours: DEFAULT_WORKING_HOURS,
    workingHoursDisplay: formatWorkingHours(DEFAULT_WORKING_HOURS),
    socials: {},
  },
  map: {
    provider: 'yandex',
    iframeUrl: null,
    zoom: 15,
    hidden: false,
  },
  cta: {
    label: DEFAULT_BOOKING_LABEL,
    url: DEFAULT_DIKIDI_URL,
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
  servicesSection: { ...DEFAULT_SITE_SETTINGS.servicesSection },
  seo: { title: '', description: '' },
  accentColor: DEFAULT_ACCENT_COLOR,
  palettes: DEFAULT_PALETTES,
  logoUrl: null,
  faviconUrl: null,
  loaded: false,
};

// Keep the admin preview and the public map identical. Never load an
// unvalidated draft URL into an iframe in an authenticated admin page.
export function mapEmbedUrl(map: SiteMap, name: string, address: string): string {
  if (map.provider === 'hidden' || map.provider === 'salon' || map.hidden) return '';
  if (map.provider === 'custom') {
    try {
      const url = new URL(map.iframeUrl || '');
      return url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
    } catch {
      return '';
    }
  }
  if (!address.trim()) return '';
  const url = new URL('https://yandex.ru/map-widget/v1/');
  url.searchParams.set('text', [name.trim(), address.trim()].filter(Boolean).join(', '));
  url.searchParams.set('z', String(map.zoom));
  return url.href;
}

export const useSiteStore = defineStore('site', () => {
  const settings = ref<SiteSettings>(JSON.parse(JSON.stringify(DEFAULTS)));
  const error = ref<string | null>(null);
  const galleryTitle = ref('');

  // Boot and admin views can request settings during the same navigation.
  let pending: Promise<void> | undefined;

  function startRequest() {
    const request: Promise<void> = api<Omit<SiteSettings, 'loaded'>>('/settings')
      .then((data) => {
        if (pending !== request) return;
        settings.value = {
          ...settings.value,
          ...data,
          googleAnalyticsId: data.googleAnalyticsId,
          palettes: resolvePalettes(data),
          loaded: true,
        };
        error.value = null;
      })
      .catch((e: unknown) => {
        if (pending !== request) return;
        error.value = e instanceof Error ? e.message : 'site settings load failed';
        settings.value.loaded = true;
      })
      .finally(() => {
        if (pending === request) pending = undefined;
      });

    pending = request;
  }

  async function fetch(force = false) {
    if (force || (!pending && !settings.value.loaded)) startRequest();
    // A storage event may replace the request while a form awaits its snapshot.
    // Do not unblock the caller on a discarded response or error.
    while (pending) await pending;
  }

  return { settings, error, fetch, galleryTitle };
});
