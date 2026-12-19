import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';
import { enableAutoUnmount, flushPromises, mount } from '@vue/test-utils';
import { createMemoryHistory, createRouter } from 'vue-router';
import { api, ApiError } from '@/api/client';
import AdminTopbar from '@/components/admin/AdminTopbar.vue';
import TeamLogin from '@/components/admin/team/TeamLogin.vue';
import { useAuthStore } from '@/stores/auth';

vi.mock('@/api/client', async (original) => ({
  ...(await original<typeof import('@/api/client')>()),
  api: vi.fn(),
}));
const request = vi.mocked(api);
const token = 'ae'.repeat(32);
const path = '/admin/invite#' + token;
const key = 'molodost-team-invite';
enableAutoUnmount(afterEach);
beforeEach(() => {
  request.mockReset();
  sessionStorage.clear();
  localStorage.clear();
  setActivePinia(createPinia());
  vi.spyOn(window.location, 'replace').mockImplementation(() => {});
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  sessionStorage.clear();
  localStorage.clear();
});
async function visit(url: string, login: object) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'public', component: { template: '<div/>' } },
      { path: '/admin/login', name: 'admin-login', component: TeamLogin },
      { path: '/admin/invite', name: 'admin-invite', component: TeamLogin },
      {
        path: '/admin/services',
        name: 'admin-services',
        meta: { requiresAuth: true },
        component: {},
      },
    ],
  });
  await router.push(url);
  request.mockResolvedValueOnce(login);
  const page = mount(TeamLogin, { attachTo: document.body, global: { plugins: [router] } });
  await flushPromises();
  return { page, router };
}

it('removes the token immediately, persists it only for an explicit Sites redirect and waits for acceptance', async () => {
  const { page, router } = await visit(path, {});
  expect(router.currentRoute.value.fullPath).toBe('/admin/invite');
  expect(page.html()).not.toContain(token);
  expect(sessionStorage.length).toBe(0);
  expect(request).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledWith(
    '/team/login',
    expect.objectContaining({ cache: 'no-store' }),
  );
  const anchor = page.get('a[href^="/signin-with-chatgpt"]');
  expect(anchor.attributes('href')).toBe('/signin-with-chatgpt?return_to=%2Fadmin%2Finvite');
  expect(anchor.attributes('target')).toBe('_top');
  anchor.element.addEventListener('click', (e) => e.preventDefault());
  await anchor.trigger('click');
  expect(sessionStorage.getItem(key)).toBe(token);
  page.unmount();

  const { page: returned } = await visit('/admin/invite', { email: 'invited@example.com' });
  expect(sessionStorage.getItem(key)).toBeNull();
  expect(returned.text()).toContain('invited@example.com');
  expect(request).toHaveBeenCalledTimes(2);
  request.mockResolvedValueOnce({ role: 'analyst' });
  await returned.get('button').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenCalledWith(
    '/team/accept',
    expect.objectContaining({ method: 'POST', body: { token } }),
  );
  expect(location.replace).toHaveBeenCalledWith('/admin/analytics');
  expect(localStorage.getItem('molodost-team-auth')).toMatch(/^\d+$/);
  expect(sessionStorage.getItem(key)).toBeNull();
});

it('lets a recipient switch accounts after using a different email without losing the invite', async () => {
  const { page } = await visit(path, { email: 'other@example.com' });
  request.mockRejectedValueOnce(new ApiError(403, 'invalid_invite', 'Другая почта'));
  await page.get('button').trigger('click');
  await flushPromises();
  expect(page.get('[role=alert]').text()).toContain('Другая почта');
  expect(location.replace).not.toHaveBeenCalled();
  const signout = page.get('a[href^="/signout-with-chatgpt"]');
  expect(signout.attributes('href')).toBe('/signout-with-chatgpt?return_to=%2Fadmin%2Finvite');
  signout.element.addEventListener('click', (e) => e.preventDefault());
  await signout.trigger('click');
  expect(sessionStorage.getItem(key)).toBe(token);
});

it('rejects a malformed token even with an older valid one in session storage', async () => {
  sessionStorage.setItem(key, token);
  const { page, router } = await visit('/admin/invite#bad', { email: 'invited@example.com' });
  expect(request).not.toHaveBeenCalled();
  expect(sessionStorage.length).toBe(0);
  expect(page.get('[role=alert]').text()).toContain('неполная');
  expect(router.currentRoute.value.hash).toBe('');
  expect(page.find('button').exists()).toBe(false);
  expect(page.find('summary').exists()).toBe(false);
});

function phone(userAgent: string, share?: (data: ShareData) => Promise<void>) {
  const writeText = vi.fn().mockResolvedValue(undefined);
  vi.stubGlobal('navigator', { userAgent, share, clipboard: { writeText } });
  vi.stubGlobal('location', {
    origin: 'https://salon.example',
    protocol: 'https:',
    assign: vi.fn(),
    replace: vi.fn(),
  });
  return writeText;
}

const iosWebView =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
const googleLogin = { googleOnly: true, clientId: 'app', nonce: 'nonce' };

it('shows browser help before Google in iOS WebView even without a Telegram marker', async () => {
  const share = vi.fn().mockResolvedValue(undefined);
  const writeText = phone(iosWebView, share);
  const { page, router } = await visit('/admin/invite?x=ignored#' + token, googleLogin);
  expect(router.currentRoute.value.fullPath).toBe('/admin/invite');
  expect(page.get('details').element.open).toBe(true);
  expect(page.text()).toContain('Продолжить с Google');
  expect(page.text()).not.toContain('ChatGPT');
  expect(share).not.toHaveBeenCalled();
  expect(writeText).not.toHaveBeenCalled();
  expect(location.assign).not.toHaveBeenCalled();
  expect(page.get('button').text()).toContain('браузер');
  await page.get('button').trigger('click');
  expect(share).toHaveBeenCalledWith({ url: 'https://salon.example' + path });
  expect(writeText).not.toHaveBeenCalled();
  expect(page.html()).not.toContain(token);
  expect(request).toHaveBeenCalledTimes(1);
  expect(sessionStorage.length).toBe(0);
});

it('recovers after the iOS chooser is blocked without copying the invite automatically', async () => {
  const share = vi.fn().mockRejectedValue(new Error('Blocked'));
  const writeText = phone(iosWebView + ' Safari/604.1 Telegram', share);
  const { page } = await visit(path, googleLogin);
  await page.get('button').trigger('click');
  await flushPromises();
  expect(share).toHaveBeenCalledTimes(1);
  expect(writeText).not.toHaveBeenCalled();
  expect(page.get('[role=status]').text()).toContain('скопируйте');
  await page.get('details button:last-of-type').trigger('click');
  expect(writeText).toHaveBeenCalledWith('https://salon.example' + path);
  expect(request).toHaveBeenCalledTimes(1);
});

it('keeps the full current link available when the app blocks copying or replaces the invite', async () => {
  const writeText = phone(iosWebView);
  writeText.mockRejectedValueOnce(new Error('Denied'));
  const { page, router } = await visit(path, {});
  expect(page.text()).toContain('Войти через ChatGPT');
  expect(page.get('button').text()).toBe('Скопировать ссылку');
  await page.get('button').trigger('click');
  await flushPromises();
  expect(page.get('[role=status]').text()).toContain('исходную ссылку');
  const other = 'b5'.repeat(32);
  request.mockResolvedValueOnce({});
  await router.push('/admin/invite#' + other);
  await flushPromises();
  expect(page.text()).not.toContain('исходную ссылку');
  await page.get('button').trigger('click');
  await flushPromises();
  expect(writeText).toHaveBeenLastCalledWith('https://salon.example/admin/invite#' + other);
  expect(page.get('[role=status]').text()).toContain('Ссылка скопирована');
  expect(page.html()).not.toContain(other);
  expect(router.currentRoute.value.hash).toBe('');
  expect(sessionStorage.length).toBe(0);
});

it('targets Chrome on Android only on tap, preserving the fragment and a copy fallback', async () => {
  const writeText = phone(
    'Mozilla/5.0 (Linux; Android 14; Pixel; wv) Chrome/130.0 Mobile Safari/537.36',
  );
  const { page } = await visit(path, googleLogin);
  expect(page.get('details').element.open).toBe(true);
  expect(location.assign).not.toHaveBeenCalled();
  expect(page.get('button').text()).toContain('Chrome');
  await page.get('button').trigger('click');
  expect(location.assign).toHaveBeenCalledWith(
    'intent://salon.example' + path + '#Intent;scheme=https;package=com.android.chrome;end',
  );
  expect(writeText).not.toHaveBeenCalled();
  await page.get('details button:last-of-type').trigger('click');
  expect(writeText).toHaveBeenCalledWith('https://salon.example' + path);
  expect(request).toHaveBeenCalledTimes(1);
  expect(page.html()).not.toContain(token);
});

it('keeps browser help optional in standalone iOS Chrome and off the regular login page', async () => {
  const writeText = phone(iosWebView + ' CriOS/131.0 Safari/604.1');
  const { page } = await visit(path, googleLogin);
  expect(page.get('details').element.open).toBe(false);
  expect(page.get('button').text()).toBe('Продолжить с Google');
  page.get('details').element.open = true;
  await page.get('details').trigger('toggle');
  await page.get('details button').trigger('click');
  expect(writeText).toHaveBeenCalledWith('https://salon.example' + path);
  page.unmount();
  const { page: regular } = await visit('/admin/login', googleLogin);
  expect(regular.find('details').exists()).toBe(false);
});

it('gates Google on user action, supplies the nonce and never falls back to a Sites invitation', async () => {
  let respond!: (response: { credential: string }) => void;
  const initialize = vi.fn((options) => {
    respond = options.callback;
  });
  const renderButton = vi.fn();
  vi.stubGlobal('google', { accounts: { id: { initialize, renderButton } } });
  const { page } = await visit(path, {
    email: 'invited@example.com',
    clientId: 'app',
    nonce: 'nonce',
  });
  expect(page.find('a[href^="/signin-with-chatgpt"]').exists()).toBe(false);
  expect(page.text()).not.toContain('Принять приглашение');
  expect(initialize).not.toHaveBeenCalled();
  await page.get('button').trigger('click');
  expect(initialize).toHaveBeenCalledWith(
    expect.objectContaining({ nonce: 'nonce', client_id: 'app', auto_select: false }),
  );
  expect(renderButton).toHaveBeenCalledTimes(1);
  expect(request).toHaveBeenCalledTimes(1);
  request.mockResolvedValueOnce({ role: 'editor' });
  respond({ credential: 'test' });
  respond({ credential: 'test' });
  await flushPromises();
  expect(request).toHaveBeenCalledTimes(2);
  expect(request).toHaveBeenCalledWith(
    '/team/google',
    expect.objectContaining({ method: 'POST', body: { credential: 'test', token } }),
  );
  expect(location.replace).toHaveBeenCalledWith('/admin/blocks');
  expect(sessionStorage.length).toBe(0);
});

it('keeps regular ChatGPT login available and enforces a safe return path when Google is blocked', async () => {
  const { page } = await visit('/admin/login?redirect=https%3A%2F%2Felsewhere.example', {
    clientId: 'valid',
    nonce: 'nonce',
  });
  const append = vi.spyOn(document.head, 'append').mockImplementation(() => {});
  expect(append).not.toHaveBeenCalled();
  await page.get('button').trigger('click');
  const script = append.mock.calls[0]![0] as HTMLScriptElement;
  expect(script.src).toBe('https://accounts.google.com/gsi/client');
  script.dispatchEvent(new Event('error'));
  await flushPromises();
  expect(script.onerror).toBeNull();
  expect(page.get('[role=alert]').text()).toContain('Google');
  expect(page.get('a[href^="/signin-with-chatgpt"]').attributes('href')).toBe(
    '/signin-with-chatgpt?return_to=%2Fadmin',
  );
});

it('offers no fallback before the provider is known and retries Google-only owner login', async () => {
  let reject!: () => void;
  const pending = new Promise((_, fail) => {
    reject = () => fail(new Error('Offline'));
  });
  const { page } = await visit('/admin/login?redirect=%2Fadmin%2Fservices', pending);
  expect(page.get('[role=status]').text()).toContain('Проверяем');
  expect(page.text()).not.toContain('ChatGPT');
  reject();
  await flushPromises();
  expect(page.text()).not.toContain('ChatGPT');
  expect(page.get('button').text()).toBe('Повторить');

  request.mockResolvedValueOnce({ googleOnly: true, clientId: 'app', nonce: 'nonce' });
  await page.get('button').trigger('click');
  await flushPromises();
  expect(page.text()).not.toContain('ChatGPT');
  expect(page.find('a[href*="chatgpt"]').exists()).toBe(false);
  let respond!: (response: { credential: string }) => void;
  const initialize = vi.fn((options) => {
    respond = options.callback;
  });
  vi.stubGlobal('google', { accounts: { id: { initialize, renderButton: vi.fn() } } });
  await page.get('button').trigger('click');
  request.mockResolvedValueOnce({ role: 'owner' });
  respond({ credential: 'owner-login' });
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith(
    '/team/google',
    expect.objectContaining({ method: 'POST', body: { credential: 'owner-login' } }),
  );
  expect(location.replace).toHaveBeenCalledWith('/admin/services');
});

it('fails closed if a Google-only invitation is missing client configuration', async () => {
  const { page } = await visit(path, { googleOnly: true, email: 'employee@example.com' });
  expect(page.text()).not.toContain('ChatGPT');
  expect(page.text()).not.toContain('Принять приглашение');
  expect(page.get('[role=alert]').text()).toContain('Google');
  expect(page.get('button').text()).toBe('Повторить');
  request.mockResolvedValueOnce({ googleOnly: true, clientId: 'app', nonce: 'second' });
  await page.get('button').trigger('click');
  await flushPromises();
  expect(page.get('button').text()).toContain('Google');
  expect(page.find('a[href*="chatgpt"]').exists()).toBe(false);
});

it('ends the Google session for the owner and keeps the hosted logout for a Sites owner', async () => {
  vi.stubEnv('MODE', 'sites');
  const auth = useAuthStore();
  request.mockResolvedValueOnce({ role: 'owner', provider: 'sites' });
  await auth.check();
  const bar = mount(AdminTopbar, { global: { stubs: { ThemePicker: true } } });
  expect(bar.get('.user__logout').attributes('href')).toBe('/signout-with-chatgpt?return_to=%2F');
  request.mockResolvedValueOnce({ role: 'owner', provider: 'google' });
  await auth.check();
  expect(bar.find('a[href*="chatgpt"]').exists()).toBe(false);
  await bar.get('button.user__logout').trigger('click');
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith('/team/logout', { method: 'POST' });
  expect(localStorage.getItem('molodost-team-auth')).toMatch(/^\d+$/);
  expect(location.replace).toHaveBeenCalledWith('/');
});

it('retries with a fresh challenge, discarding old callbacks after a rejected Google identity', async () => {
  let respond!: (response: { credential: string }) => void;
  const initialize = vi.fn((options) => {
    respond = options.callback;
  });
  vi.stubGlobal('google', { accounts: { id: { initialize, renderButton: vi.fn() } } });
  const { page } = await visit(path, { clientId: 'app', nonce: 'first' });
  await page.get('button').trigger('click');
  request
    .mockRejectedValueOnce(new ApiError(403, 'denied', 'Другой адрес'))
    .mockResolvedValueOnce({ clientId: 'app', nonce: 'second' });
  const old = respond;
  old({ credential: 'other' });
  await flushPromises();
  expect(page.get('[role=alert]').text()).toContain('Другой адрес');
  expect(request).toHaveBeenLastCalledWith('/team/login', expect.anything());
  await page.get('button').trigger('click');
  expect(initialize).toHaveBeenLastCalledWith(expect.objectContaining({ nonce: 'second' }));
  old({ credential: 'other' });
  expect(request).toHaveBeenCalledTimes(3);
  request.mockResolvedValueOnce({ role: 'admin' });
  respond({ credential: 'correct' });
  await flushPromises();
  expect(request).toHaveBeenLastCalledWith(
    '/team/google',
    expect.objectContaining({ method: 'POST', body: { token, credential: 'correct' } }),
  );
  expect(location.replace).toHaveBeenCalledWith('/admin/services');
});
