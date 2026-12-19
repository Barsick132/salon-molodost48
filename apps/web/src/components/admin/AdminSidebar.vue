<script setup lang="ts">
/**
 * AdminSidebar — navigation links.
 * Used both inline (desktop) and inside AdminLayout drawer (mobile).
 *
 * Emits `navigate` so the parent layout can close the drawer after a click.
 */
import {
  BadgePercent,
  BriefcaseBusiness,
  ChartNoAxesCombined,
  House,
  Images,
  ShoppingBag,
  Scissors,
  Settings,
  UsersRound,
} from '@lucide/vue';
import FittedName from '@/components/public/FittedName.vue';
import { useSiteStore } from '@/stores/site';
import { computed } from 'vue';
import { RouterLink } from 'vue-router';

import { useAuthStore } from '@/stores/auth';
const auth = useAuthStore();
const site = useSiteStore();
defineEmits<{ (e: 'navigate'): void }>();

const items = computed(() =>
  [
    { to: '/admin/blocks', label: 'Главная страница', icon: House },
    { to: '/admin/services', label: 'Услуги и цены', icon: Scissors },
    { to: '/admin/products', label: 'Товары', icon: ShoppingBag },
    { to: '/admin/promotions', label: 'Акции', icon: BadgePercent },
    { to: '/admin/gallery', label: 'Фото и видео', icon: Images },
    { to: '/admin/vacancies', label: 'Вакансии', icon: BriefcaseBusiness },
    { to: '/admin/analytics', label: 'Аналитика', icon: ChartNoAxesCombined },
    { to: '/admin/team', label: 'Команда', icon: UsersRound },
    { to: '/admin/settings', label: 'Настройки', icon: Settings },
  ].filter((item) => auth.canOpen(item.to.slice('/admin/'.length))),
);
</script>

<template>
  <aside class="admin-sidebar">
    <div class="brand">
      <img v-if="site.settings.logoUrl" :src="site.settings.logoUrl" alt="" />
      <FittedName :text="site.settings.brand.name" compact class="brand__text site-wordmark" />
    </div>
    <nav>
      <RouterLink v-for="i in items" :key="i.to" :to="i.to" @click="$emit('navigate')">
        <component :is="i.icon" :size="20" aria-hidden="true" />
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
  overflow-y: auto;
}
.brand img {
  flex: none;
  width: 2rem;
  height: 2rem;
  object-fit: contain;
}
.brand {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0 var(--space-2);
}
@media (max-width: 900px) {
  .brand {
    padding-right: 44px;
  }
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
</style>
