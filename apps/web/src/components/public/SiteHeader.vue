<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSiteStore } from '@/stores/site';
import { vFitName } from '@/utils/fitName';
import { phoneToTel, pickBookingPhone } from '@/utils/phone';
import BookingLink from './BookingLink.vue';
import ThemePicker from './ThemePicker.vue';

const site = useSiteStore();
const route = useRoute();
const menuOpen = ref(false);
const burger = ref<HTMLButtonElement>();
const phone = computed(() =>
  pickBookingPhone(site.settings.contact.servicesPhone, site.settings.contact.phones),
);
const links = computed(() => [
  { to: '/', label: 'Главная' },
  ...(site.settings.pages.servicesEnabled ? [{ to: '/services', label: 'Услуги' }] : []),
  ...(site.settings.gallery?.inNav ? [{ to: '/gallery', label: site.settings.gallery.title }] : []),
  { to: '/contacts', label: 'Контакты' },
]);
watch(
  () => route.fullPath,
  () => {
    menuOpen.value = false;
  },
);
function closeMenu() {
  if (!menuOpen.value) return;
  menuOpen.value = false;
  burger.value?.focus();
}
</script>

<template>
  <header
    class="site-header"
    :class="{ extended: site.settings.gallery?.inNav }"
    @keydown.esc="closeMenu"
  >
    <div class="container bar">
      <RouterLink to="/" class="brand" @click="menuOpen = false">
        <span
          v-if="site.settings.logoUrl === '/images/mark.svg'"
          class="brand__logo-mark"
          aria-hidden="true"
        ></span>
        <img
          v-else-if="site.settings.logoUrl"
          :src="site.settings.logoUrl"
          alt=""
          class="brand__logo-img"
        />
        <span v-fit-name.compact="site.settings.brand.name" class="brand__text site-wordmark">{{
          site.settings.brand.name
        }}</span>
      </RouterLink>
      <nav class="nav-desktop" aria-label="Навигация по сайту">
        <RouterLink v-for="link in links" :key="link.to" :to="link.to">{{ link.label }}</RouterLink>
      </nav>
      <a v-if="phone" :href="phoneToTel(phone)" class="phone" :aria-label="'Позвонить ' + phone">
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M7 3H4C1 3 3 11 8 16s13 7 13 4v-3l-5-2-2 2a18 18 0 0 1-7-7l2-2z" />
        </svg>
        <span>{{ phone }}</span>
      </a>
      <ThemePicker :key="route.fullPath" @open="menuOpen = false" />
      <BookingLink v-if="site.settings.cta.showInToolbar" class="toolbar-cta" />
      <button
        ref="burger"
        class="burger"
        aria-label="Меню"
        :aria-expanded="menuOpen"
        aria-controls="mobile-nav"
        @click="menuOpen = !menuOpen"
      >
        <svg
          width="28"
          height="28"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path :d="menuOpen ? 'M5 5l14 14M5 19L19 5' : 'M3 6h18M3 12h18M3 18h18'" />
        </svg>
      </button>
    </div>
    <nav v-if="menuOpen" id="mobile-nav" class="mobile-menu container" aria-label="Мобильное меню">
      <RouterLink v-for="link in links" :key="link.to" :to="link.to" @click="menuOpen = false">{{
        link.label
      }}</RouterLink>
      <BookingLink v-if="site.settings.cta.showInToolbar" @click="menuOpen = false" />
    </nav>
  </header>
</template>

<style scoped>
.site-header {
  background: var(--color-bg);
  position: sticky;
  top: 0;
  z-index: 90;
  box-shadow: 0 1px color-mix(in srgb, var(--color-border) 45%, transparent);
}
.bar,
.brand,
.nav-desktop,
.phone {
  display: flex;
  align-items: center;
}
.bar {
  min-height: var(--header-height);
  gap: clamp(1rem, 2vw, 2.4rem);
}
.brand {
  color: var(--color-text-primary);
  gap: 0.5rem;
  min-height: 44px;
  min-width: 0;
  margin-right: auto;
}
.brand__text {
  --name-min: 0.875rem;
  min-width: 0;
  overflow-wrap: normal;
  text-overflow: ellipsis;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: clip;
  overflow-clip-margin: 0.12em;
}
.brand__logo-img,
.brand__logo-mark {
  flex-shrink: 0;
  width: 3rem;
  height: 3rem;
  object-fit: contain;
}
.brand__logo-mark {
  background: var(--accent);
  transition: transform 0.65s var(--ease-out);
  mask: url('/images/mark.svg') center / contain no-repeat;
}
.brand:hover .brand__logo-mark {
  transform: rotate(90deg);
}
.brand:hover {
  color: var(--color-text-primary);
}
.nav-desktop {
  gap: clamp(1.5rem, 2.7vw, 3rem);
  margin-right: auto;
}
.extended .nav-desktop {
  gap: clamp(1rem, 1.9vw, 2rem);
}
.extended nav a {
  overflow-wrap: anywhere;
}
.extended .nav-desktop a[href='/gallery'] {
  max-width: 12rem;
  text-align: center;
  line-height: 1.25;
}
@media (max-width: 1380px) {
  .extended .phone span {
    display: none;
  }
  .extended .phone {
    min-width: 44px;
    justify-content: center;
  }
}
@media (min-width: 971px) and (max-width: 1160px) {
  .extended .bar {
    gap: 0.65rem;
  }
  .extended .nav-desktop {
    gap: 1rem;
  }
  .extended .nav-desktop a[href='/gallery'] {
    max-width: 7rem;
  }
  .extended .toolbar-cta {
    max-width: 10rem;
  }
}
nav a,
.phone {
  font-size: 0.96rem;
  font-weight: 630;
  letter-spacing: -0.023em;
  padding: 0.7rem 0;
  position: relative;
}
nav a.router-link-exact-active::after {
  content: '';
  position: absolute;
  bottom: 0.3rem;
  left: 0;
  width: 100%;
  height: 2px;
  background: var(--accent);
}
.phone {
  gap: 0.4rem;
  white-space: nowrap;
}
.toolbar-cta :deep(svg) {
  display: none;
}
.toolbar-cta {
  min-height: 2.85rem;
  padding: 0.7rem 1.25rem;
  font-size: 0.91rem;
  max-width: 18rem;
  overflow-wrap: anywhere;
}
.burger,
.mobile-menu {
  display: none;
}
@media (max-width: 1180px) {
  .phone span {
    display: none;
  }
  .phone {
    flex: none;
    width: 44px;
    justify-content: center;
  }
}
@media (max-width: 970px) {
  .nav-desktop {
    display: none;
  }
  .burger {
    display: grid;
    place-items: center;
    min-width: 44px;
    min-height: 44px;
    margin-right: -0.5rem;
  }
  .mobile-menu {
    display: grid;
    gap: 0.65rem;
    padding-block: 1rem 1.5rem;
  }
  .mobile-menu .site-action {
    padding-inline: 1rem;
  }
  .bar {
    gap: 0.5rem;
  }
  .phone svg {
    width: 23px;
    height: 23px;
  }
}
@media (max-width: 650px) {
  .toolbar-cta {
    display: none;
  }
  .brand__logo-img,
  .brand__logo-mark {
    width: 2.4rem;
    height: 2.4rem;
  }
  .brand__text {
    font-size: clamp(1.4rem, 6.75vw, 1.95rem);
  }
}
@media (max-width: 359px) {
  .bar {
    gap: 0;
  }
  .brand__logo-mark,
  .brand__logo-img {
    width: 2rem;
    height: 2rem;
  }
  .brand {
    gap: 0.25rem;
  }
}
</style>
