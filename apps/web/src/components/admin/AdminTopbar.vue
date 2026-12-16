<script setup lang="ts">
/**
 * AdminTopbar — burger on mobile (emits `open-drawer`), user info + logout.
 *
 * On narrow viewports we collapse the user email to keep the
 * logout button always reachable (the email often overflows on a
 * 360px window and the logout falls off the right edge otherwise).
 */
import ThemePicker from '@/components/public/ThemePicker.vue';
import { useAuthStore } from '@/stores/auth';

defineProps<{
  showBurger?: boolean;
}>();
defineEmits<{
  (e: 'openDrawer'): void;
}>();

const isSites = import.meta.env.MODE === 'sites';
const auth = useAuthStore();
</script>

<template>
  <header class="admin-topbar">
    <button v-if="showBurger" class="burger" @click="$emit('openDrawer')" aria-label="Открыть меню">
      <svg width="20" height="20" viewBox="0 0 20 20" fill="none">
        <path
          d="M3 5h14M3 10h14M3 15h14"
          stroke="currentColor"
          stroke-width="1.5"
          stroke-linecap="round"
        />
      </svg>
    </button>
    <a class="brand-mini" href="/" target="_blank" rel="noopener">Открыть сайт</a>
    <div class="grow" />
    <ThemePicker show-label />
    <div class="user">
      <span class="user__email">{{ auth.user?.email }}</span>
      <a v-if="isSites" href="/signout-with-chatgpt?return_to=%2F" target="_top" class="user__logout">Выйти</a>
      <button v-else class="user__logout" @click="auth.logout()">Выйти</button>
    </div>
  </header>
</template>

<style scoped>
.admin-topbar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  height: 56px;
  padding: 0 1rem;
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-1);
  position: sticky;
  top: 0;
  z-index: 50;
}
.brand-mini {
  font-size: .95rem;
  font-weight: 600; text-decoration:underline; text-underline-offset:3px;
  padding-left: 0.25rem;
}
.burger { flex: none; width:44px; height:44px; display:grid; place-items:center; }
.grow {
  flex: 1;
}
.user {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-width: 0;
}
.user__email {
  color: var(--color-text-muted);
  font-size: 0.825rem;
  max-width: 18ch;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.user__logout {
  background: transparent;
  border: 1px solid var(--color-border);
  color: var(--color-text-secondary);
  font-size: 0.825rem;
  padding: 0.55rem 0.85rem;
  border-radius: var(--radius-sm);
  cursor: pointer;
  flex-shrink: 0;
}
.user__logout:hover {
  color: var(--color-accent);
  border-color: var(--color-accent);
}

@media (max-width: 700px) {
  .admin-topbar {
    padding: 0 0.75rem;
  }
  .grow {
    display: none;
  }
  .brand-mini {
    margin-right: auto;
  }
  .user__email {
    display: none;
  }
}
@media (max-width: 380px) {
  /* Extra-small phones: tighter topbar so burger + logout both fit. */
  .admin-topbar {
    height: 52px;
    gap: 0.4rem;
  }
  .user {
    gap: 0.4rem;
  }
  .user__logout {
    padding: 0.3rem 0.6rem;
    font-size: 0.78rem;
  }
}
</style>
