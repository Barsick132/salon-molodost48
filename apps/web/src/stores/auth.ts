import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api, ApiError } from '@/api/client';
import type { AdminUser } from '@molodost/shared';

export const useAuthStore = defineStore('auth', () => {
  const user = ref<(AdminUser & { galleryTitle?: string }) | null>(null);
  const isAuthenticated = computed(() => user.value !== null);

  const accessDenied = ref(false);

  async function check() {
    accessDenied.value = false;
    try {
      user.value = await api<AdminUser>('/admin/auth/me');
    } catch (e) {
      accessDenied.value = e instanceof ApiError && e.status === 403;
      user.value = null;
    }
  }

  async function login(email: string, password: string, remember = false) {
    const res = await api<{ user: AdminUser }>('/admin/auth/login', {
      method: 'POST',
      body: { email, password, remember },
    });
    user.value = res.user;
  }

  async function logout() {
    try {
      await api('/admin/auth/logout', { method: 'POST' });
    } finally {
      user.value = null;
    }
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    await api('/admin/auth/change-password', {
      method: 'POST',
      body: { currentPassword, newPassword },
    });
  }

  async function requestEmailChange(newEmail: string) {
    await api('/admin/auth/request-email-change', {
      method: 'POST',
      body: { newEmail },
    });
  }

  async function updateProfile(data: { displayName?: string; email?: string }) {
    const res = await api<{ user: AdminUser }>('/admin/auth/me', {
      method: 'PATCH',
      body: data,
    });
    user.value = res.user;
  }

  return {
    user,
    isAuthenticated,
    accessDenied,
    check,
    login,
    logout,
    changePassword,
    requestEmailChange,
    updateProfile,
  };
});
