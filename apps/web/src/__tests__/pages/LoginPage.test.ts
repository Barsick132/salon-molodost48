import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { flushPromises, mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';

vi.mock('../../api/client.js', () => ({
  api: vi.fn(),
  ApiError: class MockApiError extends Error {
    status: number;
    code: string;
    details?: unknown;
    constructor(status: number, code: string, message: string, details?: unknown) {
      super(message);
      this.status = status;
      this.code = code;
      this.details = details;
    }
  },
}));

import { api } from '../../api/client.js';
import LoginPage from '../../pages/admin/LoginPage.vue';
import { useAuthStore } from '../../stores/auth.js';

const mockedApi = vi.mocked(api);

/**
 * Mount the LoginPage with a real Vue Router stub. LoginPage uses
 * `useRouter()` and `useRoute()` from vue-router's composition API,
 * which read from a real router instance provided via install().
 */
function mountLogin(opts: { redirect?: string } = {}) {
  // Vue Router's `useRouter()` and `useRoute()` resolve via the
  // router instance installed on the app. We navigate explicitly to
  // /login + optional ?redirect so useRoute() reads the right query.
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/login', name: 'login', component: { template: '<div />' } }],
  });
  const replaceSpy = vi.spyOn(router, 'replace');

  // Initial push ensures the route is resolved before mount so useRoute()
  // returns the query we set below.
  return router
    .push({
      name: 'login',
      query: opts.redirect ? { redirect: opts.redirect } : {},
    })
    .then(() => mount(LoginPage, { global: { plugins: [router] } }))
    .then((w) => Object.assign(w, { __replace: replaceSpy }));
}

describe('web/pages/admin/LoginPage', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('renders email and password inputs, remember-me checkbox, and submit button', async () => {
    const w = await mountLogin();
    const inputs = w.findAll('input');
    expect(inputs.some((i) => i.attributes('type') === 'email')).toBe(true);
    expect(inputs.some((i) => i.attributes('type') === 'password')).toBe(true);
    expect(inputs.some((i) => i.attributes('type') === 'checkbox')).toBe(true);
    const submit = w.find('button.submit');
    expect(submit.exists()).toBe(true);
    expect(submit.text()).toContain('Войти');
  });

  it('disables the submit button until both email and password are present', async () => {
    const w = await mountLogin();
    const submit = w.find<HTMLButtonElement>('button.submit');
    expect(submit.attributes('disabled')).toBeDefined();
    await w.find('input[type=email]').setValue('a@b.co');
    expect(submit.attributes('disabled')).toBeDefined();
    await w.find('input[type=password]').setValue('hunter2-correct-horse');
    expect(submit.attributes('disabled')).toBeUndefined();
  });

  it('keeps the submit disabled if the email does not contain @', async () => {
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('not-an-email');
    await w.find('input[type=password]').setValue('hunter2-correct-horse');
    expect(w.find('button.submit').attributes('disabled')).toBeDefined();
  });

  it('does not submit when canSubmit is false', async () => {
    const w = await mountLogin();
    await w.find('form').trigger('submit.prevent');
    expect(mockedApi).not.toHaveBeenCalled();
  });

  it('submits and calls auth.login with (email, password, remember)', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'u', email: 'a@b.co', displayName: 'A', role: 'admin' },
    });
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('a@b.co');
    await w.find('input[type=password]').setValue('hunter2-correct-horse');
    // Toggle remember=false
    await w.find('input[type=checkbox]').setValue(false);
    await w.find('form').trigger('submit.prevent');
    await flushPromises();

    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/login', {
      method: 'POST',
      body: { email: 'a@b.co', password: 'hunter2-correct-horse', remember: false },
    });
  });

  it('honours the ?redirect= query parameter after a successful login', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'u', email: 'a@b.co', displayName: 'A', role: 'admin' },
    });
    const w = await mountLogin({ redirect: '/admin/blocks' });
    await w.find('input[type=email]').setValue('a@b.co');
    await w.find('input[type=password]').setValue('hunter2-correct-horse');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();

    const router = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(router).toHaveBeenCalledWith('/admin/blocks');
  });

  it('falls back to /admin when no redirect query param is present', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'u', email: 'a@b.co', displayName: 'A', role: 'admin' },
    });
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('a@b.co');
    await w.find('input[type=password]').setValue('hunter2-correct-horse');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();

    const router = (w as unknown as { __replace: ReturnType<typeof vi.fn> }).__replace;
    expect(router).toHaveBeenCalledWith('/admin');
  });

  it('shows an error banner when login fails', async () => {
    mockedApi.mockRejectedValueOnce(new Error('Неверный email или пароль'));
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('bad@b.co');
    await w.find('input[type=password]').setValue('wrong');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();

    const error = w.find('.error');
    expect(error.exists()).toBe(true);
    expect(error.attributes('role')).toBe('alert');
    expect(error.text()).toContain('Неверный email или пароль');
  });

  it('falls back to the generic error message for non-Error rejections', async () => {
    mockedApi.mockRejectedValueOnce('plain string');
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('a@b.co');
    await w.find('input[type=password]').setValue('x');
    await w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(w.find('.error').text()).toContain('Ошибка входа');
  });

  it('switches the password field between password and text when show is toggled', async () => {
    const w = await mountLogin();
    expect(w.find('input[type=password]').exists()).toBe(true);
    const toggle = w.find('button.field__toggle');
    await toggle.trigger('click');
    expect(w.find('input[type=text]').exists()).toBe(true);
    await toggle.trigger('click');
    expect(w.find('input[type=password]').exists()).toBe(true);
  });

  it('shows loading state during the request and resets on completion', async () => {
    let resolve: (v: unknown) => void;
    mockedApi.mockImplementationOnce(
      () =>
        new Promise((r) => {
          resolve = r;
        }),
    );
    const w = await mountLogin();
    await w.find('input[type=email]').setValue('a@b.co');
    await w.find('input[type=password]').setValue('x');
    const submit = w.find<HTMLButtonElement>('button.submit');

    // Submit; don't await yet
    const pending = w.find('form').trigger('submit.prevent');
    await flushPromises();
    expect(submit.attributes('disabled')).toBeDefined();

    // Resolve
    resolve!({ user: { id: 'u', email: 'a@b.co', displayName: 'A', role: 'admin' } });
    await pending;
    await flushPromises();
    // After resolution + router.replace, loading should be back to false
    expect(w.find('button.submit').attributes('disabled')).toBeUndefined();
  });

  it('updates the remember hint text based on the checkbox state', async () => {
    const w = await mountLogin();
    // Default is remember=true
    expect(w.text()).toContain('сессия 30 дней');
    await w.find('input[type=checkbox]').setValue(false);
    expect(w.text()).toContain('только эта сессия');
  });
});
