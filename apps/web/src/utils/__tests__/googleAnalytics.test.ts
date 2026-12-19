import { webcrypto } from 'node:crypto';
import { afterEach, expect, it, vi } from 'vitest';
import { flushPromises } from '@vue/test-utils';
import { choiceKey, createMeasurement } from '../measurement';

const id = 'G-ABC1234567';
const home = { page: 'home' } as const;
const scriptUrl = 'https://www.googletagmanager.com/gtag/js?id=' + id;

function browser(measurementId = id) {
  const script = document.createElement('script');
  const appendChild = vi.fn();
  const cookies: string[] = [];
  const win = {
    dataLayer: [] as IArguments[],
    crypto: webcrypto,
    localStorage,
    fetch: vi.fn(async (_url: string, _opts: RequestInit) => new Response()),
    document: {
      visibilityState: 'visible',
      referrer: 'https://www.google.com/search?q=private',
      createElement: () => script,
      head: { appendChild },
      set cookie(value: string) {
        cookies.push(value);
      },
    },
    location: new URL('https://salon.example/contacts?name=private#my-address'),
    navigator: { userAgent: 'Mobile' },
    self: window,
    top: window,
  };
  const tracker = createMeasurement(win as unknown as Window, measurementId);
  const commands = (type: string) =>
    win.dataLayer.filter((entry) => entry[0] === type).map((entry) => Array.from(entry));
  return { win, tracker, script, cookies, commands, appendChild };
}

afterEach(() => {
  localStorage.clear();
  vi.restoreAllMocks();
});

it('requires express consent for this stream and remembers previous refusals', () => {
  const { tracker, appendChild, win } = browser();
  localStorage.setItem(choiceKey, 'allow');
  expect(tracker.readChoice()).toBeNull();
  tracker.report(home);
  localStorage.setItem(choiceKey, 'allow:' + id);
  expect(tracker.readChoice()).toBeNull();
  tracker.report(home);
  localStorage.setItem(choiceKey, 'allow:G-DIFFERENT1');
  expect(tracker.readChoice()).toBeNull();
  tracker.report(home, 'phone', 'footer');
  localStorage.setItem(choiceKey, 'deny');
  expect(tracker.readChoice()).toBe('deny');
  tracker.report(home);
  expect(win.fetch).not.toHaveBeenCalled();
  expect(win.dataLayer).toEqual([]);
  expect(appendChild).not.toHaveBeenCalled();
  tracker.choose('both');
  expect(tracker.readChoice()).toBe('both');
  tracker.report(home);
  expect(appendChild).toHaveBeenCalledTimes(1);
});

it('reports one manual page_view per visible route and only sends non-identifying fields', async () => {
  const { tracker, win, appendChild, script, commands } = browser();
  tracker.choose('both');
  win.fetch.mockRejectedValueOnce(Error('rejected'));
  tracker.report(home);
  await flushPromises();
  tracker.report(home);
  tracker.report(home, 'book', 'cover');
  const target = webcrypto.randomUUID();
  const offer = { page: 'promotion', target } as const;
  tracker.report(offer);
  tracker.report(offer, 'phone', 'header');
  expect(appendChild).toHaveBeenCalledTimes(1);
  expect(script.src).toBe(scriptUrl);
  expect(script.referrerPolicy).toBe('no-referrer');
  expect(commands('event')).toEqual([]);
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  expect(commands('config')).toEqual([
    [
      'config',
      id,
      expect.objectContaining({
        send_page_view: false,
        allow_google_signals: false,
        allow_ad_personalization_signals: false,
        cookie_domain: 'none',
        cookie_update: false,
      }),
    ],
  ]);
  expect(commands('consent').at(-1)?.[2]).toMatchObject({
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  expect(commands('event').map((event) => event[1])).toEqual([
    'page_view',
    'booking_click',
    'page_view',
    'phone_click',
  ]);
  expect(commands('event')[1]?.[2]).toMatchObject({
    send_to: id,
    salon_source: 'google',
    salon_page: 'home',
    salon_area: 'cover',
    page_referrer: '',
    page_location: 'https://salon.example/',
  });
  const local = JSON.parse(String(win.fetch.mock.calls[0]![1].body));
  const outgoing = JSON.stringify(win.dataLayer);
  for (const secret of ['private', 'my-address', local.id, local.visitor, local.session, target])
    expect(outgoing).not.toContain(secret);
});

it('stops reporting and deletes only the salon’s GA cookies when consent is withdrawn', async () => {
  const { tracker, win, cookies, commands, script } = browser();
  tracker.choose('both');
  tracker.report(home);
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  tracker.choose('deny');
  tracker.report(home, 'book', 'cover');
  await flushPromises();
  expect(Reflect.get(win, 'ga-disable-' + id)).toBe(true);
  expect(commands('consent').at(-1)?.[2]).toMatchObject({ analytics_storage: 'denied' });
  expect(cookies).toEqual([
    '_ga=; Path=/; Max-Age=0; SameSite=Lax',
    '_ga_ABC1234567=; Path=/; Max-Age=0; SameSite=Lax',
  ]);
  expect(commands('event')).toHaveLength(1);
  tracker.choose('both');
  tracker.report(home);
  await flushPromises();
  expect(Reflect.get(win, 'ga-disable-' + id)).toBe(false);
  expect(commands('event')).toHaveLength(2);
});

it.each(['withdraw', 'exit', 'blocked'])(
  'discards pending events when %s precedes script load',
  async (reason) => {
    const { tracker, win, commands, script } = browser();
    tracker.choose('both');
    tracker.report(home);
    if (reason === 'withdraw') tracker.choose('deny');
    if (reason === 'exit') tracker.stop();
    script.dispatchEvent(new Event(reason === 'blocked' ? 'error' : 'load'));
    await flushPromises();
    expect(commands('event')).toHaveLength(0);
    expect(commands('config')).toHaveLength(0);
    expect(win.fetch).toHaveBeenCalledOnce();
  },
);

it('retries a failed tag on new activity without replaying events or leaking detail IDs', async () => {
  const { tracker, script, appendChild, commands, win } = browser();
  tracker.choose('both');
  tracker.report(home);
  script.dispatchEvent(new Event('error'));
  await flushPromises();
  expect(appendChild).toHaveBeenCalledOnce();
  const fresh = document.createElement('script');
  win.document.createElement = () => fresh;
  const job = { page: 'vacancy', target: webcrypto.randomUUID() } as const;
  tracker.report(job);
  tracker.report(job, 'apply', 'content');
  expect(appendChild).toHaveBeenCalledTimes(2);
  expect(fresh.src).toBe(scriptUrl);
  fresh.dispatchEvent(new Event('load'));
  await flushPromises();
  tracker.report({ page: 'promotion', target: webcrypto.randomUUID() });
  const productId = webcrypto.randomUUID();
  tracker.report({ page: 'products' }, 'product', 'products', productId);
  tracker.report({ page: 'product', target: productId });
  await flushPromises();
  expect(commands('config')).toHaveLength(1);
  expect(commands('event').map(([, name, fields]) => [name, fields.page_location])).toEqual([
    ['page_view', 'https://salon.example/vacancies'],
    ['application_click', 'https://salon.example/vacancies'],
    ['page_view', 'https://salon.example/promotions'],
    ['page_view', 'https://salon.example/products'],
    ['product_open', 'https://salon.example/products'],
    ['page_view', 'https://salon.example/products'],
  ]);
  expect(win.fetch).toHaveBeenCalledTimes(7);
});

it('bounds repeated tag failures and skips retries after withdrawal', async () => {
  const { tracker, script, appendChild, commands } = browser();
  tracker.choose('both');
  tracker.report(home);
  script.dispatchEvent(new Event('error'));
  await flushPromises();
  tracker.choose('deny');
  tracker.report(home, 'book', 'header');
  expect(appendChild).toHaveBeenCalledOnce();
  tracker.choose('both');
  for (let i = 0; i < 5; i++) {
    tracker.report(home, 'book', 'header');
    script.dispatchEvent(new Event('error'));
    await flushPromises();
  }
  expect(appendChild).toHaveBeenCalledTimes(3);
  expect(commands('event')).toEqual([]);
});

it('keeps the salon report independent of absent, malformed or blocked GA tags', () => {
  localStorage.setItem(choiceKey, 'allow');
  for (const value of ['', 'UA-12345', 'G-1111111111&l=stream', 'G-123']) {
    const { tracker, win, appendChild } = browser(value);
    tracker.report(home);
    expect(win.fetch).toHaveBeenCalledOnce();
    expect(appendChild).not.toHaveBeenCalled();
  }
  localStorage.setItem(choiceKey, 'allow:' + id);
  const { tracker, win, appendChild } = browser('');
  tracker.report(home);
  expect(appendChild).not.toHaveBeenCalled();
  expect(win.fetch).toHaveBeenCalledOnce();
});

it('keeps the local visit and its view when GA4 is granted, then withdrawn separately', async () => {
  const { tracker, win, appendChild, script, cookies, commands } = browser();
  tracker.choose('allow');
  tracker.report(home);
  tracker.report(home, 'phone', 'footer');
  expect(appendChild).not.toHaveBeenCalled();
  expect(win.fetch).toHaveBeenCalledTimes(2);
  expect(browser().tracker.readChoice()).toBe('allow');
  tracker.choose('both');
  tracker.report(home);
  tracker.report(home);
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  expect(commands('event').map((e) => e[1])).toEqual(['page_view']);
  expect(win.fetch).toHaveBeenCalledTimes(2);
  tracker.choose('allow');
  tracker.report(home, 'book', 'header');
  await flushPromises();
  expect(Reflect.get(win, 'ga-disable-' + id)).toBe(true);
  expect(cookies).toHaveLength(2);
  expect(commands('event')).toHaveLength(1);
  expect(win.fetch).toHaveBeenCalledTimes(3);
  const local = win.fetch.mock.calls.map(([, opts]) => JSON.parse(String(opts.body)));
  expect(local.map((event) => event.action)).toEqual(['view', 'phone', 'book']);
  expect(new Set(local.map((event) => event.visitor)).size).toBe(1);
});

it('allows Google alone without a salon visit ID, even across a local-only consent change', async () => {
  const { tracker, win, script, commands } = browser();
  tracker.choose('google');
  tracker.report(home);
  tracker.report(home, 'phone', 'footer');
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  expect(commands('event').map((e) => e[1])).toEqual(['page_view', 'phone_click']);
  expect(win.fetch).not.toHaveBeenCalled();
  expect(localStorage.getItem('molodost.analytics.visit.v1')).toBeNull();
  expect(browser().tracker.readChoice()).toBe('google');
  tracker.choose('both');
  tracker.report(home);
  expect(win.fetch).toHaveBeenCalledOnce();
  tracker.choose('google');
  tracker.report(home);
  expect(localStorage.getItem('molodost.analytics.visit.v1')).toBeNull();
  await flushPromises();
  expect(commands('event')).toHaveLength(2);
});

it('resets a separate Google grant on stream changes and cancels in-flight events on partial withdrawal', async () => {
  const { tracker, script, commands, win } = browser();
  tracker.choose('both');
  tracker.report(home);
  expect(browser().tracker.readChoice()).toBe('both');
  const next = browser('G-DIFFERENT1');
  next.tracker.report(home);
  expect(next.appendChild).not.toHaveBeenCalled();
  tracker.choose('allow');
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  expect(commands('event')).toHaveLength(0);
  expect(commands('config')).toHaveLength(0);
  expect(win.fetch).toHaveBeenCalledOnce();
});

it('preserves a consented source across SPA transitions for GA4 without a salon visit', async () => {
  const { tracker, win, commands, script } = browser();
  win.location.search = '?utm_source=vk';
  tracker.choose('google');
  tracker.report(home);
  script.dispatchEvent(new Event('load'));
  await flushPromises();
  tracker.report(null);
  win.location.search = '';
  tracker.report({ page: 'services' });
  tracker.report({ page: 'services' });
  await flushPromises();
  expect(commands('event').map(([, , fields]) => fields.salon_source)).toEqual(['vk', 'vk']);
  expect(win.fetch).not.toHaveBeenCalled();
});
