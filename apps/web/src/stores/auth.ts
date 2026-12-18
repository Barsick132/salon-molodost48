import { defineStore } from 'pinia';
import { ref, computed } from 'vue';
import { api, ApiError } from '@/api/client';
import { hasSection, type AdminUser, type TeamRole } from '@molodost/shared';
type Profile = Omit<AdminUser, 'role'> & {
  role: TeamRole;
  galleryTitle?: string;
  provider?: 'sites' | 'google';
};

export const useAuthStore = defineStore('auth', () => {
  const user = ref<Profile | null>(null);
  const isAuthenticated = computed(() => user.value !== null);

  const accessDenied = ref(false);

  function canOpen(section: string) {
    if (import.meta.env.MODE !== 'sites') return section !== 'team';
    return !!user.value && hasSection(user.value.role, section);
  }
  let sequence = 0;
  async function check(background = false) {
    const id = ++sequence;
    if (!background) accessDenied.value = false;
    try {
      const next = await api<Profile>(background ? '/admin/auth/me?refresh=1' : '/admin/auth/me');
      if (id === sequence) user.value = next;
    } catch (e) {
      if (
        id !== sequence ||
        (background && !(e instanceof ApiError && [401, 403].includes(e.status)))
      )
        return;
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
    canOpen,
    accessDenied,
    check,
    login,
    logout,
    changePassword,
    requestEmailChange,
    updateProfile,
  };
});
