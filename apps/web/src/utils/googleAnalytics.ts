import {
  pageLabels,
  type Measurement,
  type MetricAction,
  type MetricPage,
} from '@/types/analytics';

// Coarsen detail URLs without exposing an item ID, query string or hash.
const paths: Record<MetricPage, string> = {
  home: '/',
  services: '/services',
  contacts: '/contacts',
  gallery: '/gallery',
  promotions: '/promotions',
  products: '/products',
  promotion: '/promotions',
  product: '/products',
  vacancies: '/vacancies',
  vacancy: '/vacancies',
};

const actions: Record<MetricAction, string> = {
  view: 'page_view',
  book: 'booking_click',
  phone: 'phone_click',
  directions: 'directions_click',
  email: 'email_click',
  social: 'social_click',
  navigate: 'navigation_click',
  category: 'category_click',
  work: 'work_open',
  promotion: 'promotion_open',
  product: 'product_open',
  vacancy: 'vacancy_open',
  apply: 'application_click',
  routeDialog: 'directions_open',
  share: 'share_click',
  faq: 'faq_open',
  galleryFilter: 'gallery_filter',
  carousel: 'carousel_click',
  moreWorks: 'more_works',
  theme: 'theme_change',
  menu: 'menu_open',
  search: 'price_search',
};

type Tag = (...args: unknown[]) => void;
type AnalyticsWindow = Window & {
  dataLayer?: IArguments[];
  gtag?: Tag;
};

interface TagState {
  attempts: number;
  loading?: Promise<Tag | undefined>;
}
const tags = new WeakMap<Window, TagState>();
const maxAttempts = 3;
const consent = {
  ad_storage: 'denied',
  ad_user_data: 'denied',
  ad_personalization: 'denied',
  analytics_storage: 'denied',
};

export function validGoogleId(value?: string) {
  return typeof value === 'string' && /^G-[A-Z0-9]{6,20}$/.test(value) ? value : undefined;
}

// Only load the script on the first consented, visible public view.
// Keep the Google queue free of events until loading has finished. This lets
// a withdrawal during a slow download cancel everything still pending.
function loadTag(win: AnalyticsWindow, id: string) {
  const state: TagState = tags.get(win) ?? { attempts: 0 };
  if (state.loading) return state.loading;
  if (state.attempts >= maxAttempts) return;
  tags.set(win, state);
  state.attempts++;
  state.loading = new Promise<Tag>((resolve, reject) => {
    const layer = (win.dataLayer ??= []);
    const tag: Tag = (win.gtag ??= function () {
      layer.push(arguments);
    });
    if (state.attempts === 1) {
      tag('consent', 'default', consent);
      tag('js', new Date());
    }
    const script = win.document.createElement('script');
    script.async = true;
    script.referrerPolicy = 'no-referrer';
    script.src = 'https://www.googletagmanager.com/gtag/js?id=' + id;
    script.onload = () => resolve(tag);
    script.onerror = () => {
      script.remove();
      reject(new Error('Google Analytics unavailable'));
    };
    win.document.head.appendChild(script);
  }).catch(() => {
    // Retry only on a new consented event. No timer or replay of failed events.
    state.loading = undefined;
    return undefined;
  });
  return state.loading;
}

export function createGoogleAnalytics(win: AnalyticsWindow, value?: string) {
  if (!value || !validGoogleId(value)) return;
  const id = value;
  const disable = 'ga-disable-' + id;
  let active: { configured: boolean } | undefined;

  function pause() {
    if (!active) return;
    active = undefined;
    Reflect.set(win, disable, true);
  }

  function revoke() {
    pause();
    try {
      if (tags.has(win)) win.gtag?.('consent', 'update', consent);
      for (const name of ['_ga', '_ga_' + id.slice(2)]) {
        win.document.cookie = name + '=; Path=/; Max-Age=0; SameSite=Lax';
      }
    } catch {
      // Cookie access can be restricted even if local storage is available.
    }
  }

  async function report({
    page,
    action,
    area,
    source,
  }: Pick<Measurement, 'page' | 'action' | 'area' | 'source'>) {
    // Never pass the original measurement, IDs, link, raw URL or form values.
    const fields = {
      page_location: win.location.origin + paths[page],
      page_title: pageLabels[page],
      page_referrer: '',
    };
    const session = (active ??= { configured: false });
    try {
      const tag = await loadTag(win, id);
      if (!tag || active !== session) return;
      if (!session.configured) {
        Reflect.set(win, disable, false);
        tag('consent', 'update', { ...consent, analytics_storage: 'granted' });
        tag('config', id, {
          ...fields,
          send_page_view: false,
          allow_google_signals: false,
          allow_ad_personalization_signals: false,
          cookie_domain: 'none',
          cookie_expires: 180 * 86400,
          cookie_update: false,
        });
        session.configured = true;
      }
      tag('event', actions[action], {
        ...fields,
        send_to: id,
        salon_page: page,
        salon_area: area,
        salon_source: source,
      });
    } catch {
      // Ad blockers and network failures must not affect the salon's own report.
    }
  }

  return { id, report, pause, revoke };
}
