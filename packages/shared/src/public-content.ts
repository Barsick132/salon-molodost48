import type { WorkingHours } from './working-hours.js';
import type { ThemePalettes } from './palettes.js';
import type { DistrictMap, ServicesSectionDto } from './site.js';
import type { Service, ServiceCategory } from './service.js';
import type { Work } from './gallery.js';
import type { Promotion } from './promotions.js';
import type { Product } from './products.js';
import type { BlockType, BlockPayloadByType } from './blocks.js';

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
  provider: 'yandex' | 'custom' | 'hidden' | 'salon';
  district?: DistrictMap;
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

export const settingSections = ['brand', 'palettes', 'contact', 'map', 'cta'] as const;
export type SettingSection = (typeof settingSections)[number];

export interface PublicSettings {
  sectionRevisions?: Partial<Record<SettingSection, number>>;
  analyticsExcluded?: boolean;
  googleAnalyticsId?: string;
  promotions?: { title: string } | null;
  products?: { title: string } | null;
  vacancies?: { title: string } | null;
  gallery?: { title: string; inNav: boolean } | null;
  brand: { name: string; tagline: string };
  contact: SiteContact;
  map: SiteMap;
  cta: SiteCta;
  pages: SiteVisibility;
  servicesSection: ServicesSectionDto;
  seo: { title: string; description: string };
  accentColor: string;
  palettes: ThemePalettes;
  logoUrl: string | null;
  faviconUrl: string | null;
}

// Shared by the Worker and Vue. Public blocks have already been filtered.
type ContentBlock<Visibility> = {
  [K in BlockType]: {
    id: string;
    type: K;
    order: number;
    payload: BlockPayloadByType[K];
  } & Visibility;
}[BlockType];
export type BlockBase = ContentBlock<{ enabled: boolean }>;
export type PublicBlock = ContentBlock<{ enabled?: boolean }>;
export type PublicHome = {
  blocks: PublicBlock[];
  works: Work[];
  promotions: Promotion[];
  products: Product[];
};
export type PublicCategory = ServiceCategory & { services: Service[] };

export interface InitialPage {
  path: string;
  settings: PublicSettings;
  categories?: PublicCategory[];
  home?: PublicHome;
}
