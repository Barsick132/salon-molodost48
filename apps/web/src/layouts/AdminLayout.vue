<script setup lang="ts">
/**
 * AdminLayout — top bar + sidebar (desktop) / drawer (mobile).
 * Burger button on mobile opens the drawer from the left.
 *
 * Drawer closes when the user navigates (route change) — we watch the
 * current path. Clicking a sidebar item also closes it immediately.
 */
import { X } from '@lucide/vue';
import { ref, watch, onMounted, onUnmounted } from 'vue';
import { teamStart } from '@molodost/shared';
import { useAuthStore } from '@/stores/auth';
import { RouterView, useRoute, useRouter } from 'vue-router';
import AdminSidebar from '@/components/admin/AdminSidebar.vue';
import AdminTopbar from '@/components/admin/AdminTopbar.vue';
import { ConfirmDialog } from '@/components/ui';

const drawerOpen = ref(false);
const isMobile = ref(false);
const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const hosted = import.meta.env.MODE === 'sites';
let mounted = false;
let checking = false;
let timer: number | undefined;
async function syncAccess() {
  if (!mounted || checking || document.hidden || !route.meta.requiresAuth) return;
  checking = true;
  const before = auth.user?.id;
  try {
    await auth.check(true);
    if (!mounted || !route.meta.requiresAuth) return;
    if (!auth.user) {
      await router.replace({ name: 'admin-login', query: { redirect: route.fullPath } });
    } else if (before !== auth.user.id) {
      // Never reuse another account's open drafts after switching in another tab.
      window.location.replace(teamStart(auth.user.role));
    } else if (!auth.canOpen(String(route.name).replace(/^admin-/, ''))) {
      await router.replace(teamStart(auth.user.role));
    }
  } finally {
    checking = false;
  }
}
function changed(e: StorageEvent) {
  if (e.key === 'molodost-team-auth') void syncAccess();
}

function closeDrawer() {
  drawerOpen.value = false;
}

function updateLayout() {
  isMobile.value = window.innerWidth <= 900;
  if (!isMobile.value) drawerOpen.value = false;
}

onMounted(() => {
  mounted = true;
  if (hosted) {
    document.addEventListener('visibilitychange', syncAccess);
    window.addEventListener('pageshow', syncAccess);
    window.addEventListener('storage', changed);
    window.addEventListener('team-refresh', syncAccess);
    if (auth.user?.provider === 'google' || auth.user?.role !== 'owner')
      timer = window.setInterval(syncAccess, 60000);
  }
  updateLayout();
  window.addEventListener('resize', updateLayout);
});
onUnmounted(() => {
  mounted = false;
  window.clearInterval(timer);
  document.removeEventListener('visibilitychange', syncAccess);
  window.removeEventListener('pageshow', syncAccess);
  window.removeEventListener('storage', changed);
  window.removeEventListener('team-refresh', syncAccess);
  window.removeEventListener('resize', updateLayout);
});

watch(
  () => route.fullPath,
  () => {
    drawerOpen.value = false;
  },
);
</script>

<template>
  <div class="admin-layout">
    <!-- Desktop sidebar (always visible, not in drawer) -->
    <div v-if="!isMobile" class="admin-sidebar-wrap">
      <AdminSidebar />
    </div>

    <div class="admin-main">
      <AdminTopbar :show-burger="isMobile" @open-drawer="drawerOpen = true" />
      <div class="admin-content">
        <RouterView />
      </div>
    </div>

    <!-- Mobile drawer -->
    <Teleport to="body">
      <Transition name="drawer">
        <div
          v-if="drawerOpen"
          class="drawer-backdrop"
          @click.self="closeDrawer"
          @keydown.esc="closeDrawer"
        >
          <div class="drawer">
            <button class="drawer-close" @click="closeDrawer" aria-label="Закрыть">
              <X :size="20" aria-hidden="true" />
            </button>
            <AdminSidebar @navigate="closeDrawer" />
          </div>
        </div>
      </Transition>
    </Teleport>
    <!-- Global confirm / alert dialog (driven by useDialog()). -->
    <ConfirmDialog />
  </div>
</template>

<style scoped>
.admin-layout {
  display: grid;
  grid-template-columns: 240px 1fr;
  align-items: start;
  min-height: 100vh;
}
.admin-sidebar-wrap {
  position: sticky;
  top: 0;
  align-self: stretch;
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}
.admin-main {
  /* CSS can reflow before Vue mounts the desktop sidebar after a resize. */
  grid-column: -2 / -1;
  grid-row: 1;
  display: flex;
  flex-direction: column;
  background: var(--color-bg);
  min-height: 100vh;
  min-width: 0;
}
.admin-content {
  width: 100%;
  max-width: 1320px;
  margin-inline: auto;
  padding: var(--space-8);
  flex: 1;
  min-width: 0;
}

@media (max-width: 900px) {
  .admin-sidebar-wrap {
    display: none;
  }
  .admin-layout {
    grid-template-columns: minmax(0, 1fr);
  }
  .admin-content {
    padding: clamp(0.75rem, 3vw, 1.25rem);
  }
}

/* Drawer — no overflow on .drawer; the inner AdminSidebar handles it.
   This avoids the double-scrollbar you got on mobile. */
.drawer-backdrop {
  position: fixed;
  inset: 0;
  z-index: 2000;
  background: rgba(0, 0, 0, 0.6);
  backdrop-filter: blur(4px);
  display: flex;
  justify-content: flex-start;
}
.drawer {
  width: min(280px, 85vw);
  background: var(--color-surface-1);
  border-right: 1px solid var(--color-border);
  height: 100vh;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  position: relative;
}
.drawer-close {
  position: absolute;
  top: 0.7rem;
  right: 0.7rem;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-secondary);
  z-index: 2;
}
.drawer-close:hover {
  background: var(--color-surface-2);
  color: var(--color-text-primary);
}

.drawer-enter-active,
.drawer-leave-active {
  transition: opacity 0.18s ease;
}
.drawer-enter-active .drawer,
.drawer-leave-active .drawer {
  transition: transform 0.22s cubic-bezier(0.16, 1, 0.3, 1);
}
.drawer-enter-from,
.drawer-leave-to {
  opacity: 0;
}
.drawer-enter-from .drawer,
.drawer-leave-to .drawer {
  transform: translateX(-100%);
}
</style>
