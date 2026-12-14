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
 * Loaded on app boot from main.ts. Cached for ~60s at the API.
 */

import { defineStore } from 'pinia';
import { ref, watch } from 'vue';
import { api } from '@/api/client';
import {
  DEFAULT_DIKIDI_URL,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_ADDRESS,
  DEFAULT_WORKING_HOURS,
  type WorkingHours,
  type ServicesSectionDto,
} from '@molodost/shared';
import { applyAccentColor } from '@/utils/accent';

export interface SiteContact {
  address: string;
  phones: string[];
  /**
   * One of `phones`, shown in the bottom CTA of the public Services
   * module. Empty string means "fall back to the first phone".
   */
  servicesPhone: string;
  email: string;
  /**
   * Structured working-hours schedule (see @molodost/shared →
   * working-hours). The public site uses `workingHoursDisplay` for
   * the rendered string; this field is what the admin form edits.
   */
  workingHours: WorkingHours;
  /** Server-formatted short string, e.g. "пн-пт 10:00–20:00". */
  workingHoursDisplay: string;
  socials: Record<string, string>;
}
export interface SiteMap {
  provider: 'yandex' | 'custom' | 'hidden';
  iframeUrl: string | null;
  zoom: number;
  hidden: boolean;
}
export interface SiteCta {
  label: string;
  url: string;
  showInToolbar: boolean;
  showInHero: boolean;
  showInCtaStripBlock: boolean;
  showInFooter: boolean;
}
export interface SiteVisibility {
  servicesEnabled: boolean;
  homeServicesSectionEnabled: boolean;
  servicesInNavEnabled: boolean;
}

export interface SiteSettings {
  brand: { name: string; tagline: string };
  contact: SiteContact;
  map: SiteMap;
  cta: SiteCta;
  pages: SiteVisibility;
  servicesSection: ServicesSectionDto;
  seo: { title: string; description: string };
  accentColor: string;
  logoUrl: string | null;
  faviconUrl: string | null;
  loaded: boolean;
}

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
    workingHoursDisplay: 'Ежедневно 10:00–20:00',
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
  // Landing-page "Услуги" preview heading copy. The defaults are the
  // canonical copy that the operator used to hard-code in HomePage.
  servicesSection: {
    subtitle: 'Услуги',
    title: 'Полный спектр.',
    description:
      'От стрижки до комплексного ухода — всё в одном месте. Записывайтесь онлайн, выбирайте мастера и удобное время.',
  },
  seo: { title: '', description: '' },
  accentColor: DEFAULT_ACCENT_COLOR,
  logoUrl: null,
  faviconUrl: null,
  loaded: false,
};

export const useSiteStore = defineStore('site', () => {
  const settings = ref<SiteSettings>(JSON.parse(JSON.stringify(DEFAULTS)));
  const error = ref<string | null>(null);

  // Boot and admin views can request settings during the same navigation.
  let pending: Promise<void> | undefined;

  async function fetch(force = false) {
    if (!force) {
      if (pending) return pending;
      if (settings.value.loaded) return;
    }

    const request: Promise<void> = api<Omit<SiteSettings, 'loaded'>>('/settings')
      .then((data) => {
        if (pending !== request) return;
        settings.value = { ...settings.value, ...data, loaded: true };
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
    return request;
  }

  // Re-apply the accent color if anything in the store mutates it
  // (e.g. SettingsPage admin saves the new value before the next
  // /api/settings fetch returns). Without this watch, the live
  // preview wouldn't update until the next full refetch.
  watch(
    () => settings.value.accentColor,
    (hex) => applyAccentColor(hex),
  );

  return { settings, error, fetch };
});
