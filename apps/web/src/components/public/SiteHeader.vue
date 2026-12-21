<script setup lang="ts">
import { Menu, Phone, X } from '@lucide/vue';
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useSiteStore } from '@/stores/site';
import FittedName from './FittedName.vue';
import { phoneToTel, pickBookingPhone } from '@/utils/phone';
import BookingLink from './BookingLink.vue';
import ThemePicker from './ThemePicker.vue';
import { useMeasure } from '@/composables/useMeasurement';
import { publicNavigation } from '@/utils/publicRoutes';
import { navigationTarget } from '@/utils/measurement';

const measure = useMeasure();
const site = useSiteStore();
const route = useRoute();
const menuOpen = ref(false);
const burger = ref<HTMLButtonElement>();
const phone = computed(() =>
  pickBookingPhone(site.settings.contact.servicesPhone, site.settings.contact.phones),
);
const links = computed(() => publicNavigation(site.settings));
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
    :class="{
      extended:
        site.settings.gallery?.inNav ||
        site.settings.vacancies ||
        site.settings.promotions ||
        site.settings.products,
      crowded: links.length > 6,
      full: links.length > 4,
      compact: links.length > 5 || links.some((link) => link.label.length > 16),
      'vacancy-open': route.name === 'vacancies',
      'promotion-open': route.name === 'promotions',
      'services-open': route.name === 'services',
      'product-open': route.name === 'products',
    }"
    @keydown.esc="closeMenu"
  >
    <div class="container bar">
      <RouterLink
        to="/"
        class="brand"
        @click.capture="measure('navigate', 'header', 'home')"
        @click="menuOpen = false"
      >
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
        <FittedName :text="site.settings.brand.name" compact class="brand__text site-wordmark" />
      </RouterLink>
      <nav class="nav-desktop" aria-label="Навигация по сайту">
        <RouterLink
          v-for="link in links"
          :key="link.to"
          :to="link.to"
          @click.capture="measure('navigate', 'header', navigationTarget(link.to))"
          >{{ link.label }}</RouterLink
        >
      </nav>
      <a
        v-if="phone"
        :href="phoneToTel(phone)"
        class="phone"
        :aria-label="'Позвонить ' + phone"
        @click.capture="measure('phone', 'header')"
      >
        <Phone :size="18" aria-hidden="true" />
        <span>{{ phone }}</span>
      </a>
      <ThemePicker :key="route.fullPath" @open="menuOpen = false" />
      <BookingLink v-if="site.settings.cta.showInToolbar" area="header" class="toolbar-cta" />
      <button
        ref="burger"
        class="burger"
        aria-label="Меню"
        :aria-expanded="menuOpen"
        aria-controls="mobile-nav"
        @click.capture="!menuOpen && measure('menu', 'header')"
        @click="menuOpen = !menuOpen"
      >
        <component :is="menuOpen ? X : Menu" :size="20" aria-hidden="true" />
      </button>
    </div>
    <nav v-if="menuOpen" id="mobile-nav" class="mobile-menu container" aria-label="Мобильное меню">
      <RouterLink
        v-for="link in links"
        :key="link.to"
        :to="link.to"
        @click.capture="measure('navigate', 'menu', navigationTarget(link.to))"
        @click="menuOpen = false"
        >{{ link.label }}</RouterLink
      >
      <BookingLink v-if="site.settings.cta.showInToolbar" area="menu" @click="menuOpen = false" />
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
.extended
  .nav-desktop
  :is(a[href='/gallery'], a[href='/vacancies'], a[href='/promotions'], a[href='/products']) {
  max-width: var(--module-width, 12rem);
  flex-shrink: 1;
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
    --module-width: 7rem;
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
nav a.router-link-exact-active::after,
.services-open nav a[href='/services']::after,
.product-open nav a[href='/products']::after,
.promotion-open nav a[href='/promotions']::after,
.vacancy-open nav a[href='/vacancies']::after {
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
@media (min-width: 971px) and (max-width: 1450px) {
  .full .bar {
    gap: clamp(0.6rem, 1.2vw, 1rem);
  }
  .full .nav-desktop {
    gap: clamp(0.8rem, 1.35vw, 1.2rem);
    --module-width: 9vw;
  }
  .full .nav-desktop a {
    flex-shrink: 0;
  }
}
@media (min-width: 1181px) {
  .crowded .bar,
  .crowded .nav-desktop {
    gap: clamp(0.75rem, 1.2vw, 1.45rem);
  }
}
@media (max-width: 1490px) {
  .crowded .phone span {
    display: none;
  }
  .crowded .phone {
    min-width: 44px;
    justify-content: center;
  }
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
@media (max-width: 1180px) {
  .compact .nav-desktop {
    display: none;
  }
  .compact :is(.burger, .mobile-menu) {
    display: grid;
  }
}
.burger {
  place-items: center;
  min-width: 44px;
  min-height: 44px;
  margin-right: -0.5rem;
}
.mobile-menu {
  max-height: calc(100dvh - var(--header-height));
  overflow-y: auto;
  gap: 0.65rem;
  padding-block: 1rem 1.5rem;
}
.mobile-menu .site-action {
  padding-inline: 1rem;
}
@media (max-width: 970px) {
  .nav-desktop {
    display: none;
  }
  .burger,
  .mobile-menu {
    display: grid;
  }
  .bar {
    gap: 0.5rem;
  }
  .phone svg {
    width: 20px;
    height: 20px;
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
