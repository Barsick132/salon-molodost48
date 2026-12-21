<script setup lang="ts">
import ContentIcon from '@/components/ui/ContentIcon.vue';
import { ChevronDown, Phone, Search, Star, X } from '@lucide/vue';
import { computed, inject, onMounted, onBeforeUnmount, ref, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { PublicCategory as CategoryWithServices } from '@molodost/shared';
import { availableLink } from '@/utils/publicRoutes';
import { categoryCopy } from '@/utils/categoryCopy';
import { api } from '@/api/client';
import BookingLink from '@/components/public/BookingLink.vue';
import ListingLinks from '@/components/public/ListingLinks.vue';
import NotFoundPage from '@/pages/NotFoundPage.vue';
import { useSiteStore } from '@/stores/site';
import { pickBookingPhone, phoneToTel } from '@/utils/phone';
import { formatPrice, formatDuration, countServices } from '@/types/services';
import { initialPageKey } from '@/utils/initialPage';
import { usePageMeasurement } from '@/composables/useMeasurement';

const site = useSiteStore();
const router = useRouter();
const route = useRoute();
const slug = computed(() => route.params.slug);

const servicesBookingDisplay = computed(() =>
  pickBookingPhone(site.settings.contact.servicesPhone, site.settings.contact.phones),
);
const servicesBookingTel = computed(() => phoneToTel(servicesBookingDisplay.value));
const onlineBooking = computed(() => {
  const { showInCtaStripBlock, url, label } = site.settings.cta;
  return (
    showInCtaStripBlock &&
    label.trim() &&
    availableLink(url.trim(), site.settings, window.location.origin) &&
    !/^\/services(?:[/?#]|$)/i.test(url)
  );
});

watchEffect(() => {
  if (!slug.value && site.settings.loaded && !site.settings.pages.servicesEnabled) {
    router.replace({ name: 'not-found', params: { catchAll: ['services'] } });
  }
});

const initial = inject(initialPageKey, undefined)?.()?.categories;
const categories = ref<CategoryWithServices[]>(initial ?? []);
const activeSlug = ref('');
const categorySections = ref<HTMLElement[]>([]);
const loading = ref(!initial);
const error = ref('');
const query = ref('');
const tabs = ref<HTMLElement>();
const selected = computed(() =>
  slug.value ? categories.value.find((category) => category.slug === slug.value) : undefined,
);
const detail = computed(() =>
  selected.value ? categoryCopy(selected.value, site.settings.contact.address) : undefined,
);
const missing = computed(
  () =>
    !site.settings.pages.servicesEnabled ||
    (!!slug.value && !loading.value && !error.value && !selected.value),
);
const measure = usePageMeasurement(
  () => (!missing.value && !loading.value && !error.value ? { page: 'services' } : null),
  () => (!missing.value && !slug.value && loading.value ? { page: 'services' } : null),
);
watch(query, (value, previous) => {
  if (value.trim() && !previous.trim()) measure('search', 'services');
});
// Returning via «Все услуги» or a #cat- link must expose the complete price list.
watch(slug, () => {
  query.value = '';
});

function normalize(text: string) {
  return text.trim().toLowerCase().replaceAll('ё', 'е');
}
const filtered = computed(() => {
  if (slug.value) return selected.value ? [selected.value] : [];
  const q = normalize(query.value);
  if (!q) return categories.value;
  return categories.value
    .map((category) => ({
      ...category,
      services: category.services.filter((s) =>
        normalize([category.name, s.name, s.description].join(' ')).includes(q),
      ),
    }))
    .filter((c) => c.services.length > 0);
});

const totalServices = computed(() =>
  filtered.value.reduce((sum, category) => sum + category.services.length, 0),
);

function pickCategory(slug: string) {
  const category = filtered.value.find((entry) => entry.slug === slug);
  if (category) measure('category', 'services', category.id);
  setActive(slug);
}

function setActive(slug: string) {
  const section = categorySections.value.find((el) => el.id === 'cat-' + slug);
  if (!section) return;
  activeSlug.value = slug;
  section.scrollIntoView({ block: 'start', behavior: 'instant' });
}

async function load() {
  if (!site.settings.pages.servicesEnabled) return;
  loading.value = true;
  error.value = '';
  try {
    const result = await api<{ categories: CategoryWithServices[] }>('/services');
    categories.value = result.categories.filter((c) => c.services.length);
  } catch (e) {
    error.value = e instanceof Error ? e.message : 'Не удалось загрузить услуги';
  } finally {
    loading.value = false;
  }
}
onMounted(() => {
  if (!initial) void load();
  else if (!slug.value && route.hash.startsWith('#cat-')) setActive(route.hash.slice(5));
});

// Home links resolve only after Vue has mounted the asynchronous list.
watch(
  [() => route.hash, loading, slug],
  ([hash, busy, category]) => {
    if (!busy && !category && hash.startsWith('#cat-')) setActive(hash.slice(5));
  },
  { flush: 'post' },
);

const viewportHeight = ref(0);
function updateHeight() {
  viewportHeight.value = window.innerHeight;
}
onMounted(() => {
  updateHeight();
  window.addEventListener('resize', updateHeight);
});
onBeforeUnmount(() => window.removeEventListener('resize', updateHeight));

watch(
  [filtered, viewportHeight],
  ([visible, height], _, onCleanup) => {
    if (slug.value) return;
    if (!visible.some((cat) => cat.slug === activeSlug.value)) {
      activeSlug.value = visible[0]?.slug ?? '';
    }
    if (!height || !visible.length || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) activeSlug.value = entry.target.id.slice(4);
        }
      },
      { rootMargin: `-150px 0px -${Math.max(0, height - 220)}px 0px` },
    );
    for (const el of categorySections.value) observer.observe(el);
    onCleanup(() => observer.disconnect());
  },
  { flush: 'post' },
);

// Keep the selected category visible in a long navigation strip without scrolling the page.
watch(
  activeSlug,
  () => {
    const list = tabs.value;
    const current = list?.querySelector<HTMLElement>('.tab--active');
    if (!list || !current || list.scrollWidth <= list.clientWidth) return;
    const left = current.getBoundingClientRect().left - list.getBoundingClientRect().left;
    if (left < 0 || left + current.offsetWidth > list.clientWidth) {
      list.scrollLeft += left + (current.offsetWidth - list.clientWidth) / 2;
    }
  },
  { flush: 'post' },
);
</script>

<template>
  <NotFoundPage v-if="missing" />
  <div v-else class="services-page" :class="{ 'services-page--detail': slug }">
    <div v-if="slug" class="container detail-tools">
      <ListingLinks to="/services" label="Все услуги" link-label="Ссылка на направление" />
    </div>
    <section v-else class="hero">
      <div class="container hero-inner">
        <div class="hero-heading">
          <h1 class="hero-title">{{ site.settings.servicesSection.title || 'Услуги и цены' }}</h1>
          <p v-if="categories.length" class="hero-lead" aria-live="polite">
            {{ countServices(totalServices) }}
          </p>
        </div>
        <div v-if="categories.length" class="search-wrap">
          <Search class="search-icon" :size="20" aria-hidden="true" />
          <input
            v-model="query"
            type="search"
            placeholder="Поиск по прайсу"
            aria-label="Найти услугу или категорию"
            class="search-input"
          />
          <button v-if="query" class="search-clear" aria-label="Очистить" @click="query = ''">
            <X :size="18" aria-hidden="true" />
          </button>
        </div>
      </div>
    </section>
    <div v-if="loading" class="container state-message" role="status">Загружаем услуги…</div>
    <div v-else-if="error" class="container state-message" role="alert">
      <p>{{ error }}</p>
      <button class="reset-btn" @click="load">Повторить</button>
    </div>
    <div v-else-if="!categories.length" class="container state-message">Нет доступных услуг</div>
    <div v-else-if="!filtered.length" class="container state-message">
      <p>По запросу «{{ query }}» ничего не нашли.</p>
      <button class="reset-btn" @click="query = ''">Показать все услуги</button>
    </div>
    <template v-else>
      <nav v-if="!slug" class="cat-tabs" aria-label="Категории услуг">
        <div class="container">
          <div class="tabs-inner" ref="tabs">
            <button
              v-for="cat in filtered"
              :key="cat.slug"
              :class="['tab', { 'tab--active': activeSlug === cat.slug }]"
              :aria-current="activeSlug === cat.slug ? 'location' : undefined"
              @click="pickCategory(cat.slug)"
            >
              <ContentIcon v-if="cat.icon" :name="cat.icon" :size="18" />
              <span class="tab__name">{{ cat.name }}</span>
              <span class="tab__count">{{ cat.services.length }}</span>
            </button>
          </div>
          <div class="picker">
            <span aria-hidden="true" class="picker__label">{{
              filtered.find((cat) => cat.slug === activeSlug)?.name
            }}</span>
            <select
              aria-label="Перейти к категории"
              :value="activeSlug"
              @change="pickCategory(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="cat in filtered" :key="cat.id" :value="cat.slug">
                {{ cat.name }} ({{ cat.services.length }})
              </option>
            </select>
            <ChevronDown :size="18" aria-hidden="true" />
          </div>
        </div>
      </nav>
      <section
        v-for="cat in filtered"
        :id="'cat-' + cat.slug"
        :key="cat.slug"
        ref="categorySections"
        class="category container"
      >
        <header class="category-head">
          <div class="category-art" :class="{ 'category-art--photo': cat.imageUrl }">
            <img
              v-if="cat.imageUrl"
              :src="cat.imageUrl"
              alt=""
              :loading="detail ? 'eager' : 'lazy'"
            />
            <h1 v-if="detail" class="category-title">{{ detail.heading }}</h1>
            <h2 v-else class="category-title">
              <RouterLink
                class="category-link"
                :to="'/services/' + cat.slug"
                @click.capture="measure('category', 'services', cat.id)"
              >
                <ContentIcon
                  v-if="cat.icon"
                  :name="cat.icon"
                  size="0.92em"
                  class="category-icon"
                />{{ cat.name }}
              </RouterLink>
            </h2>
          </div>
          <p v-if="detail?.intro || cat.description" class="category-desc">
            {{ detail?.intro || cat.description }}
          </p>
        </header>
        <div class="service-list">
          <article v-for="svc in cat.services" :key="svc.id" class="service-row">
            <div class="service-row__main">
              <div>
                <span class="service-row__name">{{ svc.name }}</span>
                <span v-if="svc.isPopular" class="popular">
                  <Star :size="16" aria-hidden="true" /> Популярное
                </span>
                <p v-if="svc.description" class="service-row__description">{{ svc.description }}</p>
              </div>
              <span class="service-row__time">{{ formatDuration(svc) }}</span>
              <span class="service-row__price">{{ formatPrice(svc) }}</span>
            </div>
          </article>
        </div>
      </section>
    </template>
    <section v-if="!loading && (servicesBookingTel || onlineBooking)" class="cta-bottom">
      <div class="container cta-bottom__inner">
        <h2>Запись на услуги</h2>
        <div class="cta-bottom__buttons">
          <a
            v-if="servicesBookingTel"
            :href="servicesBookingTel"
            class="bottom-link"
            @click.capture="measure('phone', 'services')"
          >
            <Phone :size="18" aria-hidden="true" />
            {{ servicesBookingDisplay }}
          </a>
          <BookingLink v-if="onlineBooking" area="services" class="bottom-link--accent" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.services-page {
  --tab-height: 4rem;
  --sticky-top: calc(var(--header-height) + var(--tab-height));
  overflow-wrap: anywhere;
}
.hero {
  padding-block: clamp(2.5rem, 5vw, 5.5rem) clamp(2rem, 3.7vw, 4rem);
}
.hero-inner,
.cta-bottom__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.75rem;
}
.hero-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-start;
  gap: 0.65rem 1.4rem;
}
.hero-title,
.category-title,
.cta-bottom h2 {
  font: 500 clamp(3.5rem, 7vw, 7.5rem)/1.06 var(--display);
  text-transform: uppercase;
  letter-spacing: -0.035em;
  text-wrap: balance;
}
.hero-lead {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.55rem;
  font-weight: 650;
  font-size: 0.9375rem;
}
.hero-lead::before {
  content: '';
  display: inline-block;
  width: 0.55rem;
  height: 0.55rem;
  border-radius: 50%;
  background: var(--accent);
}
.search-wrap {
  position: relative;
  width: min(25rem, 35%);
  flex-shrink: 0;
  align-self: end;
}
.search-icon,
.search-clear {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
}
.search-icon {
  left: 0;
  pointer-events: none;
}
.search-input {
  display: block;
  width: 100%;
  min-height: 3.5rem;
  border: none;
  border-radius: 0;
  border-bottom: 1px solid var(--color-border-strong);
  padding: 0.7rem 3rem 0.7rem 2.15rem;
  background: transparent;
  color: inherit;
}
.search-wrap:focus-within .search-icon {
  color: var(--color-link);
}
.search-input:focus {
  border-color: var(--color-link);
}
.search-input::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}
.search-input::-webkit-search-cancel-button {
  display: none;
}
.search-clear {
  right: 0;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
}
.search-clear:hover,
.reset-btn:hover {
  color: var(--color-link);
}
.state-message {
  padding-block: 4rem;
  text-align: center;
}
.reset-btn {
  min-height: 44px;
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
.cat-tabs {
  position: sticky;
  top: var(--header-height);
  z-index: 5;
  background: var(--color-bg);
  box-shadow:
    inset 0 1px var(--color-border),
    inset 0 -1px var(--color-border);
}
.tabs-inner {
  display: flex;
  justify-content: space-between;
  gap: clamp(1.25rem, 2vw, 2.5rem);
  height: var(--tab-height);
  overflow-x: auto;
  scrollbar-width: thin;
}
.tab {
  position: relative;
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-weight: 650;
  font-size: 0.9375rem;
  color: var(--color-text-secondary);
  transition: color 0.2s;
}
.tab::after {
  content: '';
  position: absolute;
  inset: auto 0 0;
  height: 3px;
  background: var(--accent);
  transform-origin: left;
  transform: scaleX(0);
  transition: transform 0.32s var(--ease-out);
}
.tab:focus-visible {
  outline-offset: -5px;
}
.tab:hover,
.tab--active {
  color: var(--color-text-primary);
}
.tab:hover::after,
.tab--active::after {
  transform: scaleX(1);
}
.tab__count {
  padding-bottom: 0.65rem;
  font-size: 0.8rem;
  color: var(--color-text-muted);
}
.tab--active .tab__count {
  color: var(--color-link);
}
.picker {
  display: none;
}
.category {
  display: grid;
  grid-template-columns: minmax(0, 37fr) minmax(0, 58fr);
  gap: clamp(2rem, 5vw, 5rem);
  padding-block: clamp(2.25rem, 4vw, 4.75rem);
  scroll-margin-top: var(--sticky-top);
}
.category-head {
  align-self: start;
  container-type: inline-size;
}
.category-icon {
  margin-inline-end: 0.24em;
}
.services-page--detail {
  --sticky-top: var(--header-height);
}
.detail-tools {
  padding-top: clamp(1.5rem, 3vw, 3.5rem);
}
.services-page--detail .category {
  padding-top: 0;
}
.category-link {
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-decoration-color: color-mix(in srgb, currentColor 55%, transparent);
  text-underline-offset: 0.12em;
}
.category-link:hover,
.category-link:focus-visible {
  color: inherit;
  text-decoration-color: var(--accent);
  text-decoration-thickness: 0.075em;
}
.category-art--photo .category-link::after {
  content: '';
  position: absolute;
  inset: 0;
}
.category-title {
  font-size: clamp(1.65rem, 9.7cqi, 3rem);
  hyphens: auto;
}
.category-art--photo {
  display: flex;
  align-items: end;
  position: relative;
  isolation: isolate;
  min-height: min(108cqi, 56svh);
  overflow: hidden;
  background: #171615;
  color: white;
}
.category-art img {
  position: absolute;
  inset: 0;
  z-index: -1;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.category-art img[src^='/images/'] {
  filter: saturate(0.75) contrast(1.04);
}
.category-art--photo .category-title {
  width: 100%;
  padding: 2em 6% 6.5%;
  background: linear-gradient(transparent, rgb(0 0 0 / 60%) 2em, rgb(0 0 0 / 78%));
}
.category-desc,
.service-row__description {
  color: var(--color-text-secondary);
  white-space: pre-line;
  margin-top: 0.65rem;
}
.category-desc {
  margin-top: 1.2rem;
}
.service-list {
  border-top: 1px solid currentColor;
}
.service-row {
  border-bottom: 1px solid var(--color-border);
  transition: border-color 0.2s;
}
.service-row__main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 5.25rem 8.5rem;
  align-items: baseline;
  gap: 1rem;
  padding-block: 1.25rem;
}
.service-row__name {
  font-weight: 550;
  font-size: clamp(1.05rem, 1.3vw, 1.25rem);
  letter-spacing: -0.02em;
}
.service-row__time,
.service-row__description {
  font-size: 0.9375rem;
}
.service-row__time {
  color: var(--color-text-muted);
}
.service-row__price {
  font-weight: 700;
  font-size: 1.0625rem;
  text-align: right;
  font-variant-numeric: tabular-nums;
  transition: color 0.2s;
}
@media (hover: hover) {
  .service-row:hover {
    border-color: var(--accent);
  }
  .service-row:hover .service-row__price {
    color: var(--color-link);
  }
}
.popular {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  margin-left: 0.65rem;
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-link);
}
.cta-bottom {
  background: var(--color-surface-1);
  padding-block: clamp(3rem, 6vw, 6rem);
  margin-top: clamp(1rem, 3vw, 3.5rem);
}
.cta-bottom h2 {
  font-size: clamp(2.5rem, 4.6vw, 4.75rem);
}
.cta-bottom__buttons {
  display: flex;
  align-items: center;
  gap: 1rem 2rem;
  flex-wrap: wrap;
}
.bottom-link {
  display: inline-flex;
  gap: 0.65rem;
  align-items: center;
  font-weight: 650;
  min-height: 44px;
}
@media (min-width: 961px) and (min-height: 700px) {
  .category-head {
    position: sticky;
    top: calc(var(--sticky-top) + 1.5rem);
  }
}
@media (max-width: 1100px) {
  .tabs-inner {
    display: none;
  }
  .picker {
    display: flex;
    position: relative;
    align-items: center;
    height: var(--tab-height);
  }
  .picker__label {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    padding-right: 2rem;
    font-size: 0.93rem;
    line-height: 1.2;
    font-weight: 650;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }
  .picker select {
    position: absolute;
    inset: 0;
    cursor: pointer;
    width: 100%;
    height: 100%;
    opacity: 0;
    font-size: 1rem;
  }
  .picker:focus-within {
    outline: 2px solid var(--color-link);
    outline-offset: -2px;
  }
  .picker option {
    background: var(--color-bg);
    color: var(--color-text-primary);
  }
  .picker svg {
    position: absolute;
    right: 0.35rem;
    pointer-events: none;
  }
}
@media (max-width: 960px) {
  .category {
    grid-template-columns: minmax(0, 1fr);
    gap: 1.5rem;
  }
  .category-art--photo {
    min-height: clamp(13rem, 63vw, 22rem);
  }
  .category-title {
    font-size: clamp(1.55rem, 8vw, 2.75rem);
  }
  .category-art--photo .category-title {
    padding: 1.75em 5% 1.5rem;
    background: linear-gradient(transparent, rgb(0 0 0 / 60%) 1.75em, rgb(0 0 0 / 78%));
  }
  .cta-bottom__inner {
    align-items: start;
    flex-direction: column;
  }
}
@media (max-width: 720px) {
  .services-page {
    --tab-height: 3.5rem;
  }
  .hero-inner {
    align-items: start;
    flex-direction: column;
    gap: 1rem;
  }
  .hero-title {
    font-size: clamp(2.5rem, 11vw, 4.5rem);
  }
  .hero-heading {
    gap: 0.35rem 1rem;
  }
  .hero-lead {
    margin-top: 0;
  }
  .search-wrap {
    width: 100%;
  }
  .service-row__main {
    grid-template-columns: minmax(0, 1fr) fit-content(42%);
    gap: 0.25rem 0.85rem;
    padding-block: 1rem;
  }
  .service-row__price {
    grid-area: 1 / 2;
    font-size: 1rem;
  }
  .service-row__time:empty {
    display: none;
  }
  .service-row__name {
    font-size: 1rem;
  }
  .service-row__time {
    font-size: 0.875rem;
  }
  .popular {
    display: flex;
    margin: 0.4rem 0 0;
  }
}
</style>
