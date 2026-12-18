import { afterEach, expect, it, vi } from 'vitest';
import { webcrypto } from 'node:crypto';
import { flushPromises } from '@vue/test-utils';
import type { Measurement } from '@/types/analytics';
import {
  canMeasure,
  classifyCta,
  choiceKey,
  createMeasurement,
  deviceType,
  navigationTarget,
  trafficSource,
} from '../measurement';

function browser() {
  const events: Measurement[] = [];
  const fetch = vi.fn(async (_url: string, options: RequestInit) => {
    events.push(JSON.parse(String(options.body)));
    return new Response();
  });
  const win = {
    crypto: webcrypto,
    localStorage,
    fetch,
    document: { visibilityState: 'visible', referrer: 'https://www.google.com/search?q=secret' },
    location: new URL('https://salon.example/contacts?name=secret#my-address'),
    navigator: { userAgent: 'iPhone Mobile', doNotTrack: '0', globalPrivacyControl: false },
    top: window,
    self: window,
  };
  const tracker = createMeasurement(win as unknown as Window);
  return { win, fetch, tracker, events };
}

const home = { page: 'home' } as const;
const visitKey = 'molodost.analytics.visit.v1';
afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it.each(['network', 'http'])(
  'retries a failed %s view once with the same ID on the next valid report',
  async (error) => {
    const { tracker, fetch } = browser();
    tracker.choose('allow');
    if (error === 'network') fetch.mockRejectedValueOnce(Error('offline'));
    else fetch.mockResolvedValueOnce(new Response(null, { status: 503 }));
    fetch.mockRejectedValueOnce(Error('still offline'));
    tracker.report(home);
    await flushPromises();
    expect(fetch).toHaveBeenCalledTimes(1);
    if (error === 'network') tracker.report(home, 'book', 'cover');
    else tracker.report(home);
    await flushPromises();
    tracker.report(home);
    expect(fetch.mock.calls[1]![1].body).toBe(fetch.mock.calls[0]![1].body);
    expect(fetch).toHaveBeenCalledTimes(error === 'network' ? 3 : 2);
  },
);

it.each(['consent', 'page', 'visit'])(
  'drops a failed view after the %s changes',
  async (change) => {
    const { tracker, fetch } = browser();
    tracker.choose('allow');
    fetch.mockRejectedValueOnce(Error('offline'));
    tracker.report(home);
    await flushPromises();
    if (change === 'consent') tracker.choose('deny');
    if (change === 'visit') vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 31 * 60_000);
    tracker.report(change === 'page' ? { page: 'contacts' } : home);
    expect(fetch).toHaveBeenCalledTimes(change === 'consent' ? 1 : 2);
    expect(fetch.mock.calls[1]?.[1].body).not.toBe(fetch.mock.calls[0]![1].body);
  },
);

it('classifies configurable CTAs by destination without exposing phone, email or URL contents', () => {
  const origin = 'https://salon.example';
  expect(classifyCta('tel:+79999999999', origin)).toEqual({ action: 'phone' });
  expect(classifyCta('MAILTO:team@example.test', origin)).toEqual({ action: 'email' });
  expect(classifyCta('/services#cat-hair', origin)).toEqual({
    action: 'navigate',
    target: 'services',
  });
  expect(classifyCta(origin + '/contacts?x=1', origin)).toEqual({
    action: 'navigate',
    target: 'contacts',
  });
  expect(classifyCta('https://vk.ru/salon', origin)).toEqual({ action: 'social', target: 'vk' });
  expect(classifyCta('https://t.me/salon', origin, false)).toEqual({
    action: 'social',
    target: 'telegram',
  });
  expect(classifyCta('https://booking.example/book', origin)).toEqual({ action: 'book' });
  expect(classifyCta('https://dikidi.ru/#widget=1', origin, false)).toEqual({ action: 'book' });
  expect(classifyCta('https://other.example/bio', origin, false)).toBeUndefined();
  expect(classifyCta('/admin', origin)).toBeUndefined();
  expect(classifyCta('#', origin)).toBeUndefined();
});

it('creates no identity and buffers no activity until permission is granted', () => {
  const { tracker, fetch, events } = browser();
  tracker.report(home);
  tracker.report(home, 'book', 'cover');
  expect(localStorage.length).toBe(0);
  tracker.choose('deny');
  tracker.report(home);
  expect(localStorage.getItem(visitKey)).toBeNull();
  expect(fetch).not.toHaveBeenCalled();
  tracker.choose('allow');
  tracker.report({ page: 'contacts' });
  expect(events).toHaveLength(1);
  expect(events[0]).toMatchObject({
    page: 'contacts',
    action: 'view',
    area: 'content',
    source: 'google',
    device: 'mobile',
    consent: true,
  });
  expect(events[0]?.visitor).toMatch(
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
  );
  expect(fetch).toHaveBeenCalledWith(
    '/api/measure',
    expect.objectContaining({
      method: 'POST',
      mode: 'same-origin',
      credentials: 'same-origin',
      referrerPolicy: 'origin',
      keepalive: true,
    }),
  );
  expect(JSON.stringify(fetch.mock.calls)).not.toContain('secret');
  expect(localStorage.getItem(visitKey)).not.toContain('secret');
});

it('shares IDs across tabs and clears both on withdrawal, even for a tab still open', () => {
  const first = browser();
  const second = browser();
  first.tracker.choose('allow');
  first.tracker.report(home);
  second.win.location.search = '?utm_source=vk';
  second.tracker.report({ page: 'services' });
  expect(second.events[0]).toMatchObject({
    visitor: first.events[0]!.visitor,
    session: first.events[0]!.session,
    source: 'google',
  });
  second.tracker.choose('deny');
  first.tracker.report(home, 'phone', 'footer');
  expect(first.events).toHaveLength(1);
  expect(localStorage.getItem(visitKey)).toBeNull();
  first.tracker.choose('allow');
  first.tracker.report(home);
  expect(first.events[1]!.visitor).not.toBe(first.events[0]!.visitor);
});

it('deduplicates renders, counts real navigation and starts a fresh visit before a later click', () => {
  const { tracker, events } = browser();
  const now = Date.now();
  const minute = 60_000;
  const time = vi.spyOn(Date, 'now').mockReturnValue(now);
  tracker.choose('allow');
  tracker.report(null);
  tracker.report(home);
  tracker.report(home);
  tracker.report({ page: 'services' });
  tracker.report(home);
  time.mockReturnValue(now + 29 * minute);
  tracker.report(home);
  time.mockReturnValue(now + 30 * minute);
  tracker.report(home, 'book', 'cover');
  expect(events.map((e) => e.action)).toEqual(['view', 'view', 'view', 'view', 'book']);
  expect(events[0]!.session).toBe(events[2]!.session);
  expect(events[2]!.session).not.toBe(events[3]!.session);
  expect(events[3]!.session).toBe(events[4]!.session);
  expect(events[4]!.visitor).toBe(events[0]!.visitor);
  expect(events[4]!.source).toBe('direct');
  time.mockReturnValue(now + 180 * 86_400_000);
  tracker.report(home);
  expect(events[5]!.visitor).not.toBe(events[0]!.visitor);
});

it('limits details to catalogue identifiers, social keys and named pages', () => {
  const { tracker, events } = browser();
  const target = webcrypto.randomUUID();
  const vacancy = { page: 'vacancy', target } as const;
  tracker.choose('allow');
  tracker.report({ page: 'promotion', target: 'unknown-page' });
  tracker.report(vacancy);
  tracker.report(vacancy, 'apply', 'content');
  tracker.report(vacancy, 'navigate', 'header', 'services');
  tracker.report(vacancy, 'social', 'footer', 'vk');
  tracker.report(vacancy, 'theme', 'header');
  tracker.report(vacancy, 'search', 'services', 'secret');
  tracker.report(vacancy, 'navigate', 'header', '/secret');
  tracker.report(vacancy, 'work', 'gallery', 'file-name');
  expect(events.map((e) => [e.action, e.target])).toEqual([
    ['view', target],
    ['apply', target],
    ['navigate', 'services'],
    ['social', 'vk'],
    ['theme', undefined],
  ]);
  expect(navigationTarget('/services?q=secret')).toBe('services');
  expect(navigationTarget('//other.test')).toBeUndefined();
  expect(navigationTarget('/admin/blocks')).toBeUndefined();
});

it('respects privacy signals, embedded previews and hidden tabs', () => {
  const { tracker, win, events } = browser();
  tracker.choose('allow');
  win.navigator.doNotTrack = '1';
  tracker.report(home);
  win.navigator.doNotTrack = '0';
  win.navigator.globalPrivacyControl = true;
  tracker.report(home);
  win.navigator.globalPrivacyControl = false;
  expect(canMeasure({ ...win, top: null } as unknown as Window)).toBe(false);
  win.document.visibilityState = 'hidden';
  tracker.report(home);
  expect(events).toEqual([]);
  expect(localStorage.getItem(visitKey)).toBeNull();
  win.document.visibilityState = 'visible';
  tracker.report(home);
  expect(events).toHaveLength(1);
});

it('does not break navigation with corrupt local data, blocked storage or failed requests', () => {
  const { tracker, win, fetch, events } = browser();
  localStorage.setItem(choiceKey, 'allow');
  localStorage.setItem(visitKey, '{"visitor":"secret"}');
  tracker.report(home);
  expect(events[0]!.visitor).not.toBe('secret');
  Object.defineProperty(win, 'localStorage', {
    get: () => {
      throw Error('private');
    },
  });
  const temporary = createMeasurement(win as unknown as Window);
  temporary.report(home);
  expect(events).toHaveLength(1);
  temporary.choose('allow');
  fetch.mockRejectedValueOnce(Error('offline'));
  expect(() => temporary.report(home, 'book', 'cover')).not.toThrow();
  temporary.report(home, 'phone', 'header');
  expect(events[1]!.visitor).toBe(events[2]!.visitor);
});

it('uses only broad source and device groups', () => {
  const source = (query: string, referrer: string) =>
    trafficSource(new URL('https://salon.example/' + query) as unknown as Location, referrer);
  expect(source('?utm_medium=cpc&utm_source=yandex', '')).toBe('ads');
  expect(source('?utm_source=tg', '')).toBe('telegram');
  expect(source('?utm_source=custom', 'https://m.vk.ru/club')).toBe('vk');
  expect(source('', 'https://yandex.ru/maps/123')).toBe('maps');
  expect(source('', 'https://yandex.ru/search')).toBe('yandex');
  expect(source('', 'https://salon.example/?secret')).toBe('direct');
  expect(source('', 'https://unknown.example')).toBe('referral');
  expect(deviceType({ userAgent: 'Android Tablet' } as Navigator)).toBe('tablet');
  expect(deviceType({ userAgent: 'Firefox Linux' } as Navigator)).toBe('desktop');
});
