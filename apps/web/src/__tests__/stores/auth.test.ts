import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPinia, setActivePinia } from 'pinia';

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
import { useAuthStore } from '../../stores/auth.js';

const mockedApi = vi.mocked(api);

describe('web/stores/auth — useAuthStore', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    mockedApi.mockReset();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('starts with no user and isAuthenticated=false', () => {
    const store = useAuthStore();
    expect(store.user).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it('check() populates user on success', async () => {
    const u = { id: 'cuid', email: 'a@b.co', displayName: 'A', role: 'admin' };
    mockedApi.mockResolvedValueOnce(u);
    const store = useAuthStore();
    await store.check();
    expect(store.user).toEqual(u);
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/me');
    expect(store.isAuthenticated).toBe(true);
  });

  it('check() clears user on 401/failure (but does not throw)', async () => {
    mockedApi.mockRejectedValueOnce(new Error('unauthorized'));
    const store = useAuthStore();
    await store.check();
    expect(store.user).toBeNull();
    expect(store.isAuthenticated).toBe(false);
  });

  it('login sets user from the response', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'cuid', email: 'a@b.co', displayName: 'A', role: 'admin' },
    });
    const store = useAuthStore();
    await store.login('a@b.co', 'hunter2-correct-horse', true);
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/login', {
      method: 'POST',
      body: { email: 'a@b.co', password: 'hunter2-correct-horse', remember: true },
    });
    expect(store.user?.email).toBe('a@b.co');
  });

  it('login remembers defaults to false when omitted', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'cuid', email: 'a@b.co', displayName: 'A', role: 'admin' },
    });
    const store = useAuthStore();
    await store.login('a@b.co', 'hunter2-correct-horse');
    expect(mockedApi).toHaveBeenCalledWith(
      '/admin/auth/login',
      expect.objectContaining({
        body: expect.objectContaining({ remember: false }),
      }),
    );
  });

  it('logout calls POST /admin/auth/logout and clears user (always)', async () => {
    mockedApi.mockResolvedValueOnce({});
    const store = useAuthStore();
    store.$patch({ user: { id: 'u', email: 'x', displayName: 'X', role: 'admin' } });
    await store.logout();
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/logout', { method: 'POST' });
    expect(store.user).toBeNull();
  });

  it('logout still clears user when the API call throws', async () => {
    mockedApi.mockRejectedValueOnce(new Error('network down'));
    const store = useAuthStore();
    store.$patch({ user: { id: 'u', email: 'x', displayName: 'X', role: 'admin' } });
    // logout uses try/finally so it always clears `user`, but the rejection
    // propagates — we catch it here just to assert state without failing.
    try {
      await store.logout();
    } catch {
      // expected
    }
    expect(store.user).toBeNull();
  });

  it('updateProfile PATCHes /admin/auth/me and refreshes the user', async () => {
    mockedApi.mockResolvedValueOnce({
      user: { id: 'cuid', email: 'new@b.co', displayName: 'New', role: 'admin' },
    });
    const store = useAuthStore();
    await store.updateProfile({ email: 'new@b.co', displayName: 'New' });
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/me', {
      method: 'PATCH',
      body: { email: 'new@b.co', displayName: 'New' },
    });
    expect(store.user?.email).toBe('new@b.co');
  });

  it('changePassword fires the right request but does not return anything', async () => {
    mockedApi.mockResolvedValueOnce({});
    const store = useAuthStore();
    await store.changePassword('old', 'new-strong-password');
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/change-password', {
      method: 'POST',
      body: { currentPassword: 'old', newPassword: 'new-strong-password' },
    });
    expect(store.user).toBeNull(); // unchanged
  });

  it('requestEmailChange fires POST /admin/auth/request-email-change', async () => {
    mockedApi.mockResolvedValueOnce({});
    const store = useAuthStore();
    await store.requestEmailChange('new@example.com');
    expect(mockedApi).toHaveBeenCalledWith('/admin/auth/request-email-change', {
      method: 'POST',
      body: { newEmail: 'new@example.com' },
    });
  });
});
