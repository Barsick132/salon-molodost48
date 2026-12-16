<script setup lang="ts">
/**
 * AdminSidebar — navigation links.
 * Used both inline (desktop) and inside AdminLayout drawer (mobile).
 *
 * Emits `navigate` so the parent layout can close the drawer after a click.
 *
 * Icons are inline SVGs (no font dependency) and inherit the accent
 * colour when the link is active.
 */
import { useSiteStore } from '@/stores/site';
import { RouterLink } from 'vue-router';

import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const site = useSiteStore();
defineEmits<{ (e: 'navigate'): void }>();

// Inline SVG icon paths. Each is rendered in a 20×20 viewBox so the
// icon scales with .ico width / height. Strokes use currentColor so
// the active state can colour them via the CSS rule below.
const items = [
  {
    to: '/admin/blocks',
    label: 'Главная страница',
    // House / window — the landing page is "what the visitor sees first".
    icon: 'M3 11l9-7 9 7v8a2 2 0 0 1-2 2h-3v-7H8v7H5a2 2 0 0 1-2-2v-8z',
  },
  {
    to: '/admin/services',
    label: 'Услуги и цены',
    // Scissors — universal service-icon metaphor.
    icon: 'M6 9a3 3 0 1 1-2-2.83L14 4l3 3-2.17 9.83A3 3 0 1 1 12 18l-4-4M9 12l3 3',
  },
  {
    to: '/admin/gallery',
    label: 'Фото и видео',
    icon: 'M3 5h18v14H3z M3 16l5-5 4 4 3-3 6 6 M15 8a1.5 1.5 0 1 0 3 0 1.5 1.5 0 1 0-3 0',
  },
  {
    to: '/admin/settings',
    label: 'Настройки',
    // Gear — universal settings-icon metaphor.
    icon: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.01a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z',
  },
];
</script>

<template>
  <aside class="admin-sidebar">
    <div class="brand">
      <img v-if="site.settings.logoUrl" :src="site.settings.logoUrl" alt="" />{{
        site.settings.brand.name
      }}
    </div>
    <nav>
      <RouterLink v-for="i in items" :key="i.to" :to="i.to" @click="$emit('navigate')">
        <svg class="ico" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
          <path
            :d="i.icon"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          />
        </svg>
        <span class="lbl">{{
          i.to === '/admin/gallery'
            ? site.galleryTitle ||
              auth.user?.galleryTitle ||
              site.settings.gallery?.title ||
              i.label
            : i.label
        }}</span>
      </RouterLink>
    </nav>
  </aside>
</template>

<style scoped>
/* Single, simple, full-height column. No sticky/100vh inside — those caused
   a double scrollbar and links not responding inside the mobile drawer. */
.admin-sidebar {
  background: var(--color-surface-1);
  border-right: 1px solid var(--color-border);
  padding: var(--space-6) var(--space-4);
  width: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  gap: var(--space-8);
  /* Fill the height of whatever parent contains us (desktop sticky column
     OR mobile drawer). We don't fix a viewport height here so we don't fight
     the parent. */
  flex: 1 1 auto;
  min-height: 0;
}
.brand img {
  width: 2rem;
  height: 2rem;
  object-fit: contain;
}
.brand {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  overflow-wrap: anywhere;
  font: 600 1.75rem/1.1 var(--display);
  padding: 0 var(--space-2);
}
nav {
  display: flex;
  flex-direction: column;
  gap: var(--space-1);
  flex: 1 1 auto;
  min-height: 0;
}
nav a {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  padding: 0.85rem 0.8rem;
  font-weight: 600;
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  font-size: var(--font-size-sm);
  transition: all var(--duration-fast) var(--ease-out);
  text-decoration: none;
}
nav a:hover {
  background: var(--color-surface-2);
  color: var(--color-text-primary);
}
nav a.router-link-active {
  background: var(--color-accent);
  color: var(--on-accent);
}
.lbl {
  overflow-wrap: anywhere;
  min-width: 0;
}
.ico {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 22px;
  font-size: 1rem;
}
</style>
