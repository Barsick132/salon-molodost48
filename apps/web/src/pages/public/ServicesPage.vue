<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import type { Service, ServiceCategory } from '@molodost/shared';
import { api } from '@/api/client';
import BookingLink from '@/components/public/BookingLink.vue';
import { useSiteStore } from '@/stores/site';
import { pickBookingPhone, phoneToTel } from '@/utils/phone';
import { formatPrice, formatDuration, countServices } from '@/types/services';

const site = useSiteStore();
const router = useRouter();
const route = useRoute();

const servicesBookingDisplay = computed(() =>
  pickBookingPhone(site.settings.contact.servicesPhone, site.settings.contact.phones),
);
const servicesBookingTel = computed(() => phoneToTel(servicesBookingDisplay.value));
const onlineBooking = computed(() => {
  const { showInCtaStripBlock, url, label } = site.settings.cta;
  return (
    showInCtaStripBlock &&
    label.trim() &&
    url.trim() &&
    url !== '#' &&
    !/^\/services(?:[/?#]|$)/.test(url)
  );
});

watchEffect(() => {
  if (site.settings.loaded && !site.settings.pages.servicesEnabled) {
    router.replace({ name: 'not-found' });
  }
});

type CategoryWithServices = ServiceCategory & { services: Service[] };
const categories = ref<CategoryWithServices[]>([]);
const activeSlug = ref('');
const categorySections = ref<HTMLElement[]>([]);
const loading = ref(true);
const error = ref('');
const query = ref('');
const tabs = ref<HTMLElement>();

function normalize(text: string) {
  return text.trim().toLowerCase().replaceAll('ё', 'е');
}
const filtered = computed(() => {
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
onMounted(load);

// Home links resolve only after Vue has mounted the asynchronous list.
watch(
  [() => route.hash, loading],
  ([hash, busy]) => {
    if (!busy && hash.startsWith('#cat-')) setActive(hash.slice(5));
  },
  { flush: 'post' },
);

watch(
  filtered,
  (visible, _, onCleanup) => {
    if (!visible.some((cat) => cat.slug === activeSlug.value)) {
      activeSlug.value = visible[0]?.slug ?? '';
    }
    if (!visible.length || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) activeSlug.value = entry.target.id.slice(4);
        }
      },
      { rootMargin: `-150px 0px -${Math.max(0, window.innerHeight - 220)}px 0px` },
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
  <div class="services-page">
    <section class="hero">
      <div class="container hero-inner">
        <div>
          <h1 class="hero-title">{{ site.settings.servicesSection.title || 'Услуги и цены' }}</h1>
          <p v-if="categories.length" class="hero-lead" aria-live="polite">
            {{ countServices(totalServices) }}
          </p>
        </div>
        <div v-if="categories.length" class="search-wrap">
          <svg
            class="search-icon"
            width="21"
            height="21"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.6"
            aria-hidden="true"
          >
            <circle cx="10" cy="10" r="7" />
            <path d="M15 15l6 6" stroke-linecap="round" />
          </svg>
          <input
            v-model="query"
            type="search"
            placeholder="Поиск по прайсу"
            aria-label="Найти услугу или категорию"
            class="search-input"
          />
          <button v-if="query" class="search-clear" aria-label="Очистить" @click="query = ''">
            <svg
              width="16"
              height="16"
              viewBox="0 0 16 16"
              stroke="currentColor"
              stroke-width="1.5"
              aria-hidden="true"
            >
              <path d="m2 2 12 12m0-12L2 14" />
            </svg>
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
      <nav class="cat-tabs" aria-label="Категории услуг">
        <div class="container">
          <div class="tabs-inner" ref="tabs">
            <button
              v-for="cat in filtered"
              :key="cat.slug"
              :class="['tab', { 'tab--active': activeSlug === cat.slug }]"
              :aria-current="activeSlug === cat.slug ? 'location' : undefined"
              @click="setActive(cat.slug)"
            >
              <span v-if="cat.icon" aria-hidden="true">{{ cat.icon }}</span>
              <span class="tab__name">{{ cat.name }}</span>
              <span class="tab__count">{{ cat.services.length }}</span>
            </button>
          </div>
          <div class="picker">
            <select
              aria-label="Перейти к категории"
              :value="activeSlug"
              @change="setActive(($event.target as HTMLSelectElement).value)"
            >
              <option v-for="cat in filtered" :key="cat.id" :value="cat.slug">
                {{ cat.name }} ({{ cat.services.length }})
              </option>
            </select>
            <svg
              width="18"
              height="18"
              viewBox="0 0 18 18"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              aria-hidden="true"
            >
              <path d="m3 6 6 6 6-6" />
            </svg>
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
          <img v-if="cat.imageUrl" :src="cat.imageUrl" alt="" loading="lazy" />
          <div>
            <h2 class="category-title">
              <span v-if="cat.icon" aria-hidden="true">{{ cat.icon }} </span>{{ cat.name }}
            </h2>
            <p v-if="cat.description" class="category-desc">{{ cat.description }}</p>
          </div>
        </header>
        <div class="service-list">
          <article v-for="svc in cat.services" :key="svc.id" class="service-row">
            <div class="service-row__main">
              <div>
                <span class="service-row__name">{{ svc.name }}</span>
                <span v-if="svc.isPopular" class="popular">Популярное</span>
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
          <a v-if="servicesBookingTel" :href="servicesBookingTel" class="bottom-link">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                d="M4 3h4l2 5-3 2c1.5 3 4 5.5 7 7l2-3 5 2v4c0 1-1 2-2 2C10 21 3 14 2 5a2 2 0 0 1 2-2Z"
              />
            </svg>
            {{ servicesBookingDisplay }}
          </a>
          <BookingLink v-if="onlineBooking" class="bottom-link--accent" />
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.services-page {
  --tab-height: 4.25rem;
  --sticky-top: calc(var(--header-height) + var(--tab-height));
  overflow-wrap: anywhere;
}
.hero {
  background: var(--color-surface-2);
  padding-block: clamp(2.25rem, 5vw, 4.75rem);
}
.hero-inner,
.cta-bottom__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
}
.hero-title,
.category-title,
.cta-bottom h2 {
  font-family: var(--display);
  font-weight: 550;
  letter-spacing: -0.035em;
  line-height: 1;
  text-wrap: balance;
}
.hero-title {
  font-size: clamp(3rem, 6vw, 5.75rem);
}
.hero-lead {
  margin-top: 0.65rem;
  color: var(--color-text-secondary);
}
.search-wrap {
  position: relative;
  width: min(25rem, 44%);
  flex-shrink: 0;
}
.search-icon,
.search-clear {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-secondary);
}
.search-icon {
  left: 1.15rem;
  pointer-events: none;
}
.search-input {
  width: 100%;
  border: 1px solid var(--color-border-strong);
  border-radius: 2rem;
  padding: 0.95rem 3rem;
  background: var(--color-surface-1);
  color: inherit;
}
.search-input::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}
.search-input::-webkit-search-cancel-button {
  display: none;
}
.search-clear {
  right: 0.35rem;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
}
.search-clear:hover {
  background: var(--color-surface-2);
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
.reset-btn:hover {
  color: var(--color-link);
}
.cat-tabs {
  position: sticky;
  top: var(--header-height);
  z-index: 5;
  background: var(--color-bg);
  box-shadow: inset 0 -1px var(--color-border);
}
.tabs-inner {
  display: flex;
  justify-content: space-between;
  gap: 2rem;
  height: var(--tab-height);
  overflow-x: auto;
  scrollbar-width: thin;
}
.tab {
  flex: none;
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  font-weight: 600;
  font-size: 0.9375rem;
  color: var(--color-text-secondary);
  border-bottom: 2px solid transparent;
  transition:
    border-color 0.2s,
    color 0.2s;
}
.tab:focus-visible {
  outline-offset: -4px;
}
.tab:hover,
.tab--active {
  color: var(--color-text-primary);
  border-color: var(--color-link);
}
.tab__count {
  font-size: 0.875rem;
  color: var(--color-text-muted);
}
.picker {
  display: none;
}
.category {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr);
  gap: clamp(2rem, 7vw, 7rem);
  padding-block: clamp(2rem, 4vw, 4rem);
  scroll-margin-top: var(--sticky-top);
}
.category-head {
  align-self: start;
}
.category-head img {
  width: 100%;
  aspect-ratio: 1.32;
  object-fit: cover;
  border-radius: var(--radius-lg);
  margin-bottom: 1.25rem;
}
.category-title,
.cta-bottom h2 {
  font-size: clamp(1.875rem, 2.75vw, 2.75rem);
  hyphens: manual;
}
.category-desc,
.service-row__description {
  color: var(--color-text-secondary);
  white-space: pre-line;
  margin-top: 0.6rem;
}
.service-list {
  border-top: 1px solid var(--color-border);
}
.service-row {
  border-bottom: 1px solid var(--color-border);
}
.service-row__main {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 5.5rem 8.5rem;
  align-items: baseline;
  gap: 1rem;
  padding-block: 1.2rem;
}
.service-row__name {
  font-weight: 550;
  font-size: 1.125rem;
}
.service-row__time {
  color: var(--color-text-muted);
  font-size: 0.9375rem;
}
.service-row__price {
  font-weight: 650;
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.service-row__description {
  font-size: 0.9375rem;
}
.popular {
  display: inline-block;
  margin-left: 0.5rem;
  padding: 0.1rem 0.55rem;
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  border-radius: 1rem;
  font-size: 0.875rem;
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
.cta-bottom {
  background: var(--color-surface-2);
  padding-block: clamp(2rem, 5vw, 4rem);
  margin-top: 3rem;
}
@media (min-width: 961px) and (min-height: 700px) {
  .category-head {
    position: sticky;
    top: calc(var(--sticky-top) + 2rem);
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
  .picker select {
    appearance: none;
    cursor: pointer;
    min-height: 44px;
    width: 100%;
    padding: 0.6rem 2rem 0.6rem 0;
    color: inherit;
    font-weight: 600;
    border: none;
    background: var(--color-bg);
    text-overflow: ellipsis;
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
    gap: 1.75rem;
  }
  .category-head {
    display: flex;
    gap: 1rem;
    align-items: center;
  }
  .category-head img {
    width: clamp(5rem, 20vw, 10rem);
    aspect-ratio: 1;
    flex: none;
    margin: 0;
  }
  .category-title {
    font-size: clamp(1.75rem, 6vw, 2.75rem);
  }
}
@media (max-width: 720px) {
  .hero-inner,
  .cta-bottom__inner {
    align-items: start;
    flex-direction: column;
  }
  .search-wrap {
    width: 100%;
  }
  .search-input {
    padding-inline: 2.65rem;
  }
  .search-icon {
    left: 0.85rem;
  }
  .service-row__main {
    grid-template-columns: minmax(0, 1fr) fit-content(42%);
    gap: 0.25rem 0.85rem;
    padding-block: 1rem;
  }
  .service-row__price {
    grid-area: 1 / 2;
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
    display: table;
    margin: 0.4rem 0 0;
  }
}
@media (max-width: 374px) {
  .category-head {
    gap: 0.75rem;
  }
  .category-head img {
    width: 4rem;
  }
  .category-title {
    font-size: 1.55rem;
  }
}
</style>
