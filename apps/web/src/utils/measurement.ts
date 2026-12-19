import { networkForUrl, socialNetworks } from '@molodost/shared';
import { pageLabels, sourceLabels } from '@/types/analytics';
import { createGoogleAnalytics, validGoogleId } from './googleAnalytics';
import type {
  Measurement,
  MetricAction,
  MetricArea,
  MetricDevice,
  MetricPage,
  MetricSource,
} from '@/types/analytics';

export const choiceKey = 'molodost.analytics.choice.v1';
const visitKey = 'molodost.analytics.visit.v1';
const maxAge = 180 * 86_400_000;
const timeout = 30 * 60_000;
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;

export type Choice = 'allow' | 'google' | 'both' | 'deny' | null;
export const allowsSalon = (value: Choice) => value === 'allow' || value === 'both';
export const allowsGoogle = (value: Choice) => value === 'google' || value === 'both';

// Neither the former combined grant nor a different stream authorizes Google.
function storedChoice(raw: string | null, id?: string): Choice {
  if (raw === 'deny') return 'deny';
  if (raw === 'v2:allow') return 'allow';
  if (!id) {
    if (raw === 'allow' || (raw?.startsWith('allow:') && validGoogleId(raw.slice(6))))
      return 'allow';
    if (raw?.startsWith('v2:both:') && validGoogleId(raw.slice(8))) return 'allow';
    return null;
  }
  if (raw === 'v2:both:' + id) return 'both';
  if (raw === 'v2:google:' + id) return 'google';
  return null;
}

export type ViewedPage =
  | { page: Exclude<MetricPage, 'promotion' | 'product' | 'vacancy'>; target?: never }
  | { page: 'promotion' | 'product' | 'vacancy'; target: string };
export type MeasureAction = (
  action: Exclude<MetricAction, 'view'>,
  area: MetricArea,
  target?: string,
) => void;

export function navigationTarget(path: string): MetricPage | undefined {
  if (/^\/(?:[?#]|$)/.test(path)) return 'home';
  const key = path.match(/^\/([a-z]+)(?:[/?#]|$)/)?.[1];
  return key && Object.hasOwn(pageLabels, key) ? (key as MetricPage) : undefined;
}

// The salon can change any booking button to a phone number, profile or site link.
// A secondary cover link may also lead to an unrelated external page.
export function classifyCta(
  href: string,
  origin: string,
  booking = true,
):
  | {
      action: 'phone' | 'email' | 'social' | 'navigate' | 'book';
      target?: string;
    }
  | undefined {
  const link = href.trim();
  if (/^tel:.+/i.test(link)) return { action: 'phone' };
  if (/^mailto:.+/i.test(link)) return { action: 'email' };
  if (!/^(?:\/(?![\\/])|https:\/\/)/i.test(link)) return;
  try {
    const url = new URL(link, origin);
    if (url.origin === origin) {
      const target = navigationTarget(url.pathname);
      if (target) return { action: 'navigate', target };
      return;
    }
    const network = networkForUrl(link);
    if (network) return { action: 'social', target: network.key };
    if (booking || /(^|\.)dikidi\.ru$/.test(url.hostname)) return { action: 'book' };
  } catch {
    // A malformed or old link is not a conversion.
  }
}

// Only identifiers supplied by a public content component can be dimensions.
function validTarget(action: MetricAction, target?: string) {
  if (action === 'navigate') return target && Object.hasOwn(pageLabels, target);
  if (action === 'social') return socialNetworks.some((item) => item.key === target);
  if (action === 'category') return target && /^[a-z0-9-]{1,80}$/.test(target);
  if (['work', 'promotion', 'product', 'vacancy'].includes(action))
    return target && uuid.test(target);
  return target === undefined;
}

interface Visit {
  visitor: string;
  session: string;
  source: MetricSource;
  created: number;
  active: number;
}

// Classify locally. Neither campaign values nor referring URLs leave the browser.
export function trafficSource(location: Location, referrer: string): MetricSource {
  const query = new URLSearchParams(location.search);
  const medium = query.get('utm_medium')?.toLowerCase() ?? '';
  const source = query.get('utm_source')?.toLowerCase() ?? '';
  if (/^(cpc|ppc|cpm|paid|paid_social|ads|display|context)$/.test(medium)) return 'ads';
  if (/^(maps|yandex_maps|google_maps|2gis)$/.test(source)) return 'maps';
  if (/^(vk|vk\.com|vk\.ru|vkontakte)$/.test(source)) return 'vk';
  if (/^(telegram|tg|t\.me)$/.test(source)) return 'telegram';
  if (/^(google|yandex)$/.test(source)) return source === 'google' ? 'google' : 'yandex';
  if (
    /^(social|ok|instagram|facebook|whatsapp|youtube|tiktok|max)$/.test(source) ||
    medium === 'social'
  )
    return 'social';
  try {
    const url = new URL(referrer);
    if (url.origin === location.origin || !/^https?:$/.test(url.protocol)) return 'direct';
    const host = url.hostname;
    if (/(^|\.)(maps\.(google|yandex)\.[a-z.]+|2gis\.ru)$/.test(host)) return 'maps';
    const maps = /^\/maps(\/|$)/.test(url.pathname);
    if (/(^|\.)google\.[a-z]{2,3}(?:\.[a-z]{2})?$/.test(host)) return maps ? 'maps' : 'google';
    if (/(^|\.)(ya\.ru|yandex\.[a-z]{2,3})$/.test(host)) return maps ? 'maps' : 'yandex';
    if (/(^|\.)(vk\.(ru|com)|vkontakte\.ru)$/.test(host)) return 'vk';
    if (/(^|\.)(t\.me|telegram\.(org|me))$/.test(host)) return 'telegram';
    if (/(^|\.)(bing\.com|duckduckgo\.com|search\.yahoo\.com|go\.mail\.ru)$/.test(host))
      return 'search';
    if (
      /(^|\.)(ok\.ru|max\.ru|instagram\.com|facebook\.com|whatsapp\.com|youtube\.com|tiktok\.com|x\.com|t\.co)$/.test(
        host,
      )
    )
      return 'social';
    return 'referral';
  } catch {
    return 'direct';
  }
}

export function deviceType(nav: Navigator): MetricDevice {
  if (
    /iPad|Tablet|Android(?!.*Mobile)/i.test(nav.userAgent) ||
    (nav.maxTouchPoints > 1 && /Macintosh/.test(nav.userAgent))
  )
    return 'tablet';
  return /Mobile|Android|iPhone|iPod/i.test(nav.userAgent) ? 'mobile' : 'desktop';
}

export function canMeasure(win: Window) {
  const nav = win.navigator as Navigator & { globalPrivacyControl?: boolean };
  return (
    win.self === win.top &&
    !nav.globalPrivacyControl &&
    !['1', 'yes'].includes(nav.doNotTrack || '') &&
    typeof win.crypto?.randomUUID === 'function'
  );
}

function validVisit(raw: string | null, now: number) {
  if (!raw) return;
  try {
    const record: Visit = JSON.parse(raw);
    if (
      Number.isSafeInteger(record.created) &&
      Number.isSafeInteger(record.active) &&
      record.created <= record.active &&
      record.active <= now &&
      now - record.created < maxAge &&
      typeof record.visitor === 'string' &&
      uuid.test(record.visitor) &&
      typeof record.session === 'string' &&
      uuid.test(record.session) &&
      typeof record.source === 'string' &&
      Object.hasOwn(sourceLabels, record.source)
    )
      return record;
  } catch {
    /* An old or damaged record is never sent. */
  }
}

export function createMeasurement(win: Window, googleId?: string) {
  const google = createGoogleAnalytics(win, googleId);
  let storage: Storage | undefined;
  try {
    storage = win.localStorage;
  } catch {
    /* Private browsing. */
  }
  let choice: Choice = null;
  let memory: Visit | undefined;
  let storageFull = false;
  let lastView: Measurement | undefined;
  let retry = false;
  let googleSession: { view: ViewedPage | null; active: number; source: MetricSource } | undefined;

  function applyChoice(value: Choice) {
    if (allowsGoogle(choice) && !allowsGoogle(value)) {
      google?.revoke();
      googleSession = undefined;
    }
    choice = value;
    if (!allowsSalon(choice)) {
      memory = undefined;
      storageFull = false;
      lastView = undefined;
      try {
        storage?.removeItem(visitKey);
      } catch {
        /* Storage is unavailable. */
      }
    }
    return choice;
  }

  function readChoice() {
    if (!storage) return choice;
    try {
      return applyChoice(storedChoice(storage.getItem(choiceKey), google?.id));
    } catch {
      storage = undefined;
      return applyChoice(null);
    }
  }

  function choose(value: Exclude<Choice, null>) {
    if (!google && allowsGoogle(value)) value = allowsSalon(value) ? 'allow' : 'deny';
    const record =
      !google || value === 'deny'
        ? value
        : value === 'allow'
          ? 'v2:allow'
          : 'v2:' + value + ':' + google.id;
    try {
      storage?.setItem(choiceKey, record);
    } catch {
      // A full store may still let us remove a grant that was just withdrawn.
      try {
        storage?.removeItem(choiceKey);
        storage?.removeItem(visitKey);
      } catch {
        /* The browser is blocking storage. */
      }
      storage = undefined;
    }
    return applyChoice(value);
  }

  function sameView(view: ViewedPage, current: Visit) {
    return (
      lastView?.session === current.session &&
      lastView.visitor === current.visitor &&
      lastView.page === view.page &&
      lastView.target === view.target
    );
  }

  function visit(view: ViewedPage, action?: MetricAction) {
    const now = Date.now();
    const old = storage && !storageFull ? validVisit(storage.getItem(visitKey), now) : memory;
    const sameVisitor = old && now - old.created < maxAge;
    const sameSession = sameVisitor && now - old.active < timeout;
    if (!action && sameSession && sameView(view, old)) return retry ? old : undefined;
    const next: Visit = {
      visitor: sameVisitor ? old.visitor : win.crypto.randomUUID(),
      created: sameVisitor ? old.created : now,
      session: sameSession ? old.session : win.crypto.randomUUID(),
      source: sameSession
        ? old.source
        : memory
          ? 'direct'
          : trafficSource(win.location, win.document.referrer),
      active: now,
    };
    memory = next;
    try {
      storage?.setItem(visitKey, JSON.stringify(next));
    } catch {
      storageFull = true;
    }
    return next;
  }

  async function send(body: Measurement, retryable = false) {
    try {
      const response = await win.fetch('/api/measure', {
        method: 'POST',
        mode: 'same-origin',
        credentials: 'same-origin',
        keepalive: true,
        referrerPolicy: 'origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      if (response.ok) return;
    } catch {
      /* Offline or blocked. */
    }
    // A late failure after navigation or withdrawal must not revive a previous view.
    if (retryable && lastView === body) retry = true;
  }

  // A newly visible page and the first interaction after inactivity both start with one view.
  function report(
    view: ViewedPage | null,
    action?: MetricAction,
    area?: MetricArea,
    target?: string,
  ) {
    if (!view) {
      lastView = undefined;
      if (googleSession) googleSession.view = null;
      return;
    }
    if (!canMeasure(win) || win.document.visibilityState === 'hidden') return;
    if (view.target !== undefined && !uuid.test(view.target)) return;
    const permission = readChoice();
    const click = action && area && validTarget(action, target);
    try {
      // Each counter observes its own first view. Enabling one must never duplicate the
      // other's view, and Google-only activity must not allocate a salon visitor ID.
      if (google && allowsGoogle(permission)) {
        const now = Date.now();
        const expired = googleSession && now - googleSession.active >= timeout;
        const source: MetricSource = expired
          ? 'direct'
          : (googleSession?.source ?? trafficSource(win.location, win.document.referrer));
        const page = view.page;
        if (
          expired ||
          googleSession?.view?.page !== page ||
          googleSession.view.target !== view.target
        ) {
          googleSession = { view, active: now, source };
          void google.report({ page, source, action: 'view', area: 'content' });
        }
        if (click && action && area) {
          googleSession.active = now;
          void google.report({ page, source, action, area });
        }
      }
      if (!allowsSalon(permission)) return;
      const current = visit(view, action);
      if (!current) return;
      const { session, visitor, source } = current;
      const device = deviceType(win.navigator);
      const event = (action: MetricAction, area: MetricArea, target?: string): Measurement => ({
        consent: true,
        id: win.crypto.randomUUID(),
        visitor,
        session,
        page: view.page,
        action,
        area,
        source,
        device,
        target,
      });
      if (!lastView || !sameView(view, current)) {
        retry = false;
        lastView = event('view', 'content', view.target);
        void send(lastView, true);
      } else if (retry) {
        retry = false;
        void send(lastView);
      }
      if (click && action && area) {
        const detail = ['book', 'phone', 'email', 'share', 'apply'].includes(action)
          ? view.target
          : undefined;
        void send(event(action, area, target ?? detail));
      }
    } catch {
      /* Client restrictions must never interfere with navigation or booking. */
    }
  }
  return { readChoice, choose, report, stop: () => google?.pause() };
}
