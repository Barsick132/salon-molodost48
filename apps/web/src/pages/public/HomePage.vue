<script setup lang="ts">
import {
  inject,
  computed,
  onMounted,
  ref,
  watch,
  onBeforeUnmount,
  type ObjectDirective,
} from 'vue';
import { useSiteStore } from '@/stores/site';
import { useBlocksStore, type BlockBase } from '@/stores/blocks';
import { api } from '@/api/client';
import ContentIcon from '@/components/ui/ContentIcon.vue';
import { Minus, Plus } from '@lucide/vue';
import { countServices, type ServiceCategorySummary } from '@/types/services';
import CoverStory from '@/components/public/CoverStory.vue';
import BookingLink from '@/components/public/BookingLink.vue';

import WorksDisplay from '@/components/public/WorksDisplay.vue';
import PromotionsDisplay from '@/components/public/PromotionsDisplay.vue';
import ProductsDisplay from '@/components/public/ProductsDisplay.vue';
import { chooseWorks } from '@/utils/gallery';
import { selectedPromotions } from '@/utils/promotions';
import { selectedProducts } from '@/utils/products';
import type { Gallery, Work, Promotion, Promotions, Product, Products } from '@molodost/shared';
import { usePublicRefresh } from '@/composables/usePublicRefresh';
import { initialPageKey } from '@/utils/initialPage';
import { usePageMeasurement } from '@/composables/useMeasurement';

const props = defineProps<{
  preview?: BlockBase[];
  gallery?: Gallery;
  promotions?: Promotions;
  products?: Products;
  focusId?: string;
}>();
const site = useSiteStore();
const store = useBlocksStore();
const initial = !props.preview ? inject(initialPageKey, undefined)?.() : undefined;
const loaded = ref(!!initial?.home);
if (initial?.home) void store.fetchPublic(initial.home);
const measure = usePageMeasurement(
  () =>
    !props.preview && loaded.value && !store.loading && !store.error ? { page: 'home' } : null,
  () => (!props.preview && !loaded.value && !store.error ? { page: 'home' } : null),
);
if (!props.preview)
  usePublicRefresh((newDay) => {
    if (newDay || store.promotions.length || store.products.length) void store.fetchPublic();
  });
const categories = ref<ServiceCategorySummary[]>(initial?.categories ?? []);
const catalogueError = ref(false);
const previewEnabled = computed(
  () =>
    site.settings.loaded &&
    site.settings.pages.servicesEnabled &&
    site.settings.pages.homeServicesSectionEnabled,
);
const pageBlocks = computed(() => props.preview ?? store.blocks);
const needCategories = computed(
  () =>
    previewEnabled.value ||
    (site.settings.pages.servicesEnabled &&
      !props.preview &&
      store.works.some((i) => i.categoryId)),
);
const heading = computed(() => site.settings.servicesSection);
const services = computed(() =>
  categories.value.map((category) => {
    const prices = category.services.flatMap((service) =>
      service.priceFrom == null ? [] : [service.priceFrom],
    );
    return {
      ...category,
      count: countServices(category.services.length),
      price: prices.length ? 'от ' + Math.min(...prices).toLocaleString('ru-RU') + ' ₽' : '',
    };
  }),
);

const workSets = computed(() => {
  const result = new Map<string, Work[]>();
  for (const b of pageBlocks.value) {
    if (b.type !== 'gallery') continue;
    const items = props.gallery ? props.gallery.items : store.works;
    result.set(b.id, chooseWorks(items, b.payload));
  }
  return result;
});
const promotionSets = computed(() => {
  const result = new Map<string, Promotion[]>();
  for (const b of pageBlocks.value) {
    if (b.type !== 'promotions' || b.enabled === false) continue;
    const mode = !props.preview ? 'public' : props.focusId === b.id ? 'editor' : 'page';
    if (mode === 'page' && !props.promotions?.options.enabled) continue;
    const items = props.preview ? (props.promotions?.items ?? []) : store.promotions;
    result.set(b.id, selectedPromotions(items, b.payload.selection, mode));
  }
  return result;
});
const productSets = computed(() => {
  const result = new Map<string, Product[]>();
  const items = props.preview ? (props.products?.items ?? []) : store.products;
  for (const b of pageBlocks.value) {
    if (b.type !== 'products' || b.enabled === false) continue;
    if (props.preview && props.focusId !== b.id && !props.products?.options.enabled) continue;
    result.set(b.id, selectedProducts(items, b.payload.selection));
  }
  return result;
});
const sections = computed(() => {
  const list = pageBlocks.value.filter((b) => {
    if (b.enabled === false) return false;
    if (b.type === 'promotions') return promotionSets.value.get(b.id)?.length;
    if (b.type === 'products') return productSets.value.get(b.id)?.length;
    if (b.type === 'gallery')
      return (
        workSets.value.get(b.id)?.length &&
        (props.gallery
          ? props.gallery.options.enabled || (props.focusId === b.id && b.enabled)
          : site.settings.gallery)
      );
    if (b.type === 'catalogue') return previewEnabled.value && services.value.length;
    return true;
  });
  // Older APIs have no explicit catalogue position.
  if (
    !props.preview &&
    previewEnabled.value &&
    services.value.length &&
    !pageBlocks.value.some((b) => b.type === 'catalogue')
  ) {
    const index = list.findIndex((b) => b.type === 'hero') + 1;
    list.splice(index, 0, {
      id: 'catalogue',
      type: 'catalogue',
      payload: {},
      enabled: true,
      order: index,
    });
  }
  return list;
});

const firstHeroId = computed(() => sections.value.find((section) => section.type === 'hero')?.id);

// A keyed block owns its animation. Newly inserted blocks can appear in any
// position. Without observer support the content is already visible.
let observer: IntersectionObserver | undefined;
const vReveal: ObjectDirective<HTMLElement> = {
  mounted(element) {
    if (!window.IntersectionObserver || matchMedia('(prefers-reduced-motion: reduce)').matches)
      return;
    observer ??= new IntersectionObserver((entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add('in-view');
        observer?.unobserve(entry.target);
      }
    });
    observer.observe(element);
  },
  unmounted(element) {
    observer?.unobserve(element);
  },
};
onBeforeUnmount(() => observer?.disconnect());

async function loadCatalogue(signal?: AbortSignal) {
  catalogueError.value = false;
  try {
    const data = await api<{ categories: ServiceCategorySummary[] }>('/services', { signal });
    if (signal?.aborted) return;
    categories.value = data.categories.filter((c) => c.services.length);
  } catch {
    if (!signal?.aborted && previewEnabled.value) catalogueError.value = true;
  }
}
onMounted(async () => {
  if (props.preview || initial?.home) return;
  await store.fetchPublic();
  loaded.value = true;
});
watch(
  needCategories,
  (visible, previous, cleanup) => {
    if (!visible || (previous === undefined && initial?.categories)) return;
    const controller = new AbortController();
    cleanup(() => controller.abort());
    void loadCatalogue(controller.signal);
  },
  { immediate: true },
);
</script>

<template>
  <div class="home">
    <section
      v-for="(b, idx) in sections"
      :key="b.id"
      v-reveal
      :data-block="b.id"
      :data-motion="b.payload.motion !== false ? 'on' : 'off'"
      :class="
        b.type === 'hero'
          ? ['hero', 'hero--' + b.payload.textAlign, 'hero--h-' + b.payload.textAlignHorizontal]
          : b.type === 'catalogue'
            ? 'services'
            : b.type
      "
      :data-h-align="b.type === 'hero' ? b.payload.textAlignHorizontal : undefined"
    >
      <CoverStory
        v-if="b.type === 'hero'"
        :cover="b.payload"
        :first="b.id === firstHeroId"
        :more="idx < sections.length - 1"
      />

      <div v-else-if="b.type === 'catalogue'" class="container">
        <div class="catalogue-heading">
          <div>
            <p v-if="heading.subtitle" class="subtitle">{{ heading.subtitle }}</p>
            <h2 v-if="heading.title">{{ heading.title }}</h2>
            <p v-if="heading.description" class="description">{{ heading.description }}</p>
          </div>
          <RouterLink
            class="all-link"
            to="/services"
            @click.capture="measure('navigate', 'services', 'services')"
            >Весь прайс</RouterLink
          >
        </div>
        <div class="service-grid">
          <article
            v-for="(s, i) in services"
            :key="s.id"
            class="service-row"
            :style="{ '--step': i % 4 }"
          >
            <RouterLink
              :to="{ path: '/services', hash: '#cat-' + s.slug }"
              @click.capture="measure('category', 'services', s.id)"
            >
              <div v-if="s.imageUrl" class="service-photo">
                <img :src="s.imageUrl" loading="lazy" alt="" />
              </div>
              <h3 class="service-row__name">
                <ContentIcon v-if="s.icon" :name="s.icon" class="category-icon" size="1em" />{{
                  s.name
                }}
              </h3>
              <div class="service-row__meta">
                <span>{{ s.count }}</span
                ><span v-if="s.price">{{ s.price }}</span>
              </div>
            </RouterLink>
          </article>
        </div>
      </div>

      <div v-else-if="b.type === 'promotions' || b.type === 'products'" class="container">
        <div class="catalogue-heading">
          <div>
            <h2>
              {{
                b.payload.title ||
                props[b.type]?.options.title ||
                site.settings[b.type]?.title ||
                (b.type === 'products' ? 'Товары' : 'Акции')
              }}
            </h2>
            <p v-if="b.payload.description" class="description">{{ b.payload.description }}</p>
          </div>
          <RouterLink
            v-if="b.payload.showLink"
            :to="'/' + b.type"
            class="all-link"
            @click.capture="measure('navigate', b.type, b.type)"
          >
            {{ b.type === 'products' ? 'Все товары' : 'Все акции' }}
          </RouterLink>
        </div>
        <ProductsDisplay
          v-if="b.type === 'products'"
          :items="productSets.get(b.id) ?? []"
          home
          :preview="!!preview"
        />
        <PromotionsDisplay
          v-else
          :items="promotionSets.get(b.id) ?? []"
          home
          :preview="!!preview"
        />
      </div>
      <div v-else-if="b.type === 'gallery'" class="container">
        <div class="catalogue-heading">
          <div>
            <h2>{{ b.payload.title || gallery?.options.title || site.settings.gallery?.title }}</h2>
            <p v-if="b.payload.description" class="description">{{ b.payload.description }}</p>
          </div>
          <RouterLink
            v-if="b.payload.showLink"
            to="/gallery"
            class="all-link"
            @click.capture="measure('navigate', 'gallery', 'gallery')"
            >Смотреть все</RouterLink
          >
        </div>
        <WorksDisplay
          :items="workSets.get(b.id) ?? []"
          :admin="!!preview"
          :layout="b.payload.layout"
          :show-titles="b.payload.showTitles"
          :show-descriptions="b.payload.showDescriptions"
          :categories="services"
        />
      </div>
      <div v-else-if="b.type === 'faq'" class="container questions">
        <h2>{{ b.payload.title }}</h2>
        <div>
          <details
            v-for="(item, i) in b.payload.items"
            :key="i"
            @toggle="($event.target as HTMLDetailsElement).open && measure('faq', 'content')"
          >
            <summary>
              {{ item.question }}<Plus class="expand" :size="24" aria-hidden="true" /><Minus
                class="collapse"
                :size="24"
                aria-hidden="true"
              />
            </summary>
            <p>{{ item.answer }}</p>
          </details>
        </div>
      </div>
      <ul v-else-if="b.type === 'stats'" class="stats-row container">
        <li v-for="(item, i) in b.payload.items" :key="i">
          <strong>{{ item.value }}</strong
          >{{ item.label }}
        </li>
      </ul>

      <div v-else-if="b.type === 'advantages'" class="container">
        <p v-if="b.payload.subtitle" class="subtitle">{{ b.payload.subtitle }}</p>
        <h2 v-if="b.payload.title">{{ b.payload.title }}</h2>
        <p v-if="b.payload.description" class="description">{{ b.payload.description }}</p>
        <div class="feature-list">
          <article v-for="(item, i) in b.payload.items" :key="i" :style="{ '--step': i % 4 }">
            <div v-if="item.icon" class="feature-icon">
              <ContentIcon :name="item.icon" :size="30" />
            </div>
            <h3>{{ item.title }}</h3>
            <p>{{ item.description }}</p>
          </article>
        </div>
      </div>

      <div v-else-if="b.type === 'cta-strip'" class="container booking-row">
        <div>
          <p v-if="b.payload.eyebrow" class="subtitle">{{ b.payload.eyebrow }}</p>
          <h2>{{ b.payload.title }}</h2>
          <p v-if="b.payload.lead" class="description">{{ b.payload.lead }}</p>
        </div>
        <BookingLink
          v-if="site.settings.cta.showInCtaStripBlock"
          area="booking"
          class="cta-strip__btn"
        />
      </div>
    </section>
    <div v-if="(!preview && store.error) || catalogueError" class="container retry" role="alert">
      <p>Не удалось загрузить {{ store.error ? 'страницу' : 'прайс' }}.</p>
      <button class="site-action" @click="store.error ? store.fetchPublic() : loadCatalogue()">
        Попробовать ещё раз
      </button>
    </div>
  </div>
</template>

<style scoped>
.home {
  overflow-wrap: anywhere;
}
.home > section {
  scroll-margin-top: var(--header-height);
}
.home > section:not(.hero),
.retry {
  padding-block: clamp(3.4rem, 6vw, 7rem);
}
.home > section.services {
  padding-top: clamp(2.7rem, 4.5vw, 5.6rem);
}
h2,
.stats strong {
  font: 500 clamp(3.3rem, 6.2vw, 6.6rem)/1.1 var(--display);
  letter-spacing: -0.045em;
  text-transform: uppercase;
  text-wrap: balance;
}
.subtitle {
  margin-bottom: 0.75rem;
  font-weight: 650;
}
.description {
  font-size: clamp(1rem, 1.3vw, 1.3rem);
  max-width: 40rem;
  margin-top: 1rem;
  white-space: pre-line;
}
.catalogue-heading,
.booking-row {
  display: flex;
  justify-content: space-between;
  gap: 1.25rem;
  align-items: center;
}
.all-link {
  flex: none;
  padding: 0.8rem 1.65rem;
  font-weight: 650;
  border-radius: 2rem;
  border: 1px solid currentColor;
  font-size: 1rem;
  transition:
    background 0.25s,
    color 0.25s;
}
.all-link:hover {
  color: var(--color-bg);
  background: var(--color-text-primary);
}
.service-grid,
.feature-list,
.stats-row {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 15rem), 1fr));
  gap: clamp(1rem, 1.5vw, 1.8rem);
  list-style: none;
}
.service-grid,
.feature-list:not(:first-child) {
  margin-top: clamp(2rem, 3.25vw, 3.5rem);
}
.service-grid {
  grid-template-columns: repeat(4, minmax(0, 1fr));
}
.service-photo {
  aspect-ratio: 0.83;
  overflow: hidden;
  background: var(--color-surface-1);
}
.service-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition:
    transform 0.75s var(--ease-out),
    filter 0.65s;
}
.service-photo img[src^='/images/'] {
  filter: saturate(0.68) contrast(1.05);
}
.service-row a {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.service-row a:is(:hover, :focus-visible) img {
  transform: scale(1.055);
  filter: none;
}
.service-row h3 {
  font: 700 clamp(1.3rem, 1.8vw, 1.95rem)/1.15 var(--font-base);
  letter-spacing: -0.045em;
  margin: 1.15rem 0 1.5rem;
}
.service-row__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  justify-content: space-between;
  margin-top: auto;
  color: var(--color-text-secondary);
  border-top: 1px solid var(--color-border);
  padding-top: 0.75rem;
}
.service-row__meta span + span {
  font-weight: 750;
  color: var(--color-text-primary);
}
.products .products-display,
.promotions .offers,
.gallery .works {
  margin-top: clamp(1.5rem, 3.25vw, 3.5rem);
}
.questions {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: clamp(2rem, 6vw, 6rem);
}
.questions details {
  border-block-start: 1px solid var(--color-border-strong);
}
.questions details:last-child {
  border-block-end: 1px solid var(--color-border-strong);
}
.questions summary {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  cursor: pointer;
  list-style: none;
  padding-block: 1.4rem;
  font-size: clamp(1.15rem, 1.7vw, 1.8rem);
  letter-spacing: -0.025em;
  font-weight: 650;
  line-height: 1.3;
}
.questions summary::-webkit-details-marker {
  display: none;
}
.questions details[open] .expand,
.questions details:not([open]) .collapse {
  display: none;
}
.category-icon {
  margin-inline-end: 0.3em;
}
.questions details p {
  padding: 0 2rem 1.6rem 0;
  color: var(--color-text-secondary);
  line-height: 1.65;
  white-space: pre-line;
  font-size: clamp(1rem, 1.2vw, 1.2rem);
}
@media (max-width: 900px) {
  .questions {
    grid-template-columns: minmax(0, 1fr);
  }
}
.advantages,
.stats {
  background: var(--color-surface-1);
}
.stats-row li,
.feature-list article {
  border-top: 1px solid var(--color-border-strong);
  padding-top: 1.5rem;
}
.feature-list h3 {
  font-size: clamp(1.6rem, 2.4vw, 2.35rem);
  letter-spacing: -0.045em;
  margin-bottom: 0.6rem;
}
.feature-list p {
  max-width: 36ch;
  color: var(--color-text-secondary);
  font-size: clamp(1rem, 1.13vw, 1.2rem);
}
.feature-icon {
  margin-bottom: 1.4rem;
  min-height: 2.2rem;
  color: var(--color-link);
}
.stats-row strong {
  display: block;
  margin-bottom: 0.7rem;
}
.booking-row .site-action {
  flex-shrink: 0;
  max-width: 40%;
}
@media (max-width: 980px) {
  .service-grid,
  .stats-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 2.5rem;
  }
  .feature-list {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 12rem), 1fr));
  }
}
@media (max-width: 760px) {
  h2,
  .stats strong {
    font-size: clamp(2.5rem, 9vw, 3.5rem);
  }
  .feature-list {
    grid-template-columns: 1fr;
    gap: 2rem;
  }
  .feature-list p {
    max-width: none;
  }
  .feature-icon {
    margin-bottom: 0.6rem;
  }
  .catalogue-heading {
    gap: 0.65rem;
    flex-wrap: wrap;
  }
  .all-link {
    font-size: 0.93rem;
    padding: 0.72rem 0;
    border: none;
    border-radius: 0;
    text-decoration: underline;
    text-underline-offset: 5px;
  }
  .service-photo {
    aspect-ratio: 0.8;
  }
  .service-row h3 {
    font-size: clamp(1rem, 4.3vw, 1.4rem);
    margin: 1rem 0;
  }
  .service-row__meta {
    font-size: 0.875rem;
    gap: 0.25rem;
  }
  .booking-row {
    flex-direction: column;
    align-items: flex-start;
  }
  .booking-row .site-action {
    max-width: 100%;
  }
}
@media (max-width: 475px) {
  .service-grid {
    grid-template-columns: 1fr;
    gap: 2rem;
  }
  .service-photo {
    aspect-ratio: 1.38;
  }
  .service-row h3 {
    font-size: 1.4rem;
  }
  .service-row__meta {
    font-size: 0.95rem;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .in-view[data-motion='on'] .works,
  .in-view[data-motion='on'] .offers,
  .in-view[data-motion='on'] details,
  .in-view[data-motion='on'] .service-row,
  .in-view[data-motion='on'] .feature-list article,
  .in-view[data-motion='on'] .booking-row,
  .in-view[data-motion='on'] .stats-row {
    animation: reveal 0.74s calc(var(--step, 0) * 80ms) var(--ease-out) backwards;
  }
}
@keyframes reveal {
  from {
    transform: translateY(1.8rem);
    opacity: 0;
  }
  to {
    transform: none;
    opacity: 1;
  }
}
.home :deep([data-motion='off'] *),
.home :deep([data-motion='off'] *::before),
.home :deep([data-motion='off'] *::after) {
  animation: none !important;
  transition: none !important;
}
</style>
