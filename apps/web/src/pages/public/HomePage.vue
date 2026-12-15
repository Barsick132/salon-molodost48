<script setup lang="ts">
import { computed, onMounted, ref, watch, onBeforeUnmount, type ObjectDirective } from 'vue';
import { useSiteStore } from '@/stores/site';
import { useBlocksStore } from '@/stores/blocks';
import { api } from '@/api/client';
import { renderAdvantageIcon, isKnownAdvantageIcon } from '@/utils/advantage-icons';
import { countServices, type ServiceCategorySummary } from '@/types/services';
import CoverStory from '@/components/public/CoverStory.vue';
import BookingLink from '@/components/public/BookingLink.vue';

const site = useSiteStore();
const store = useBlocksStore();
const categories = ref<ServiceCategorySummary[]>([]);
const catalogueError = ref(false);
const previewEnabled = computed(
  () =>
    site.settings.loaded &&
    site.settings.pages.servicesEnabled &&
    site.settings.pages.homeServicesSectionEnabled,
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

// Keep the owner's block order. The catalogue belongs directly after the first cover,
// and remains available when all editorial blocks are hidden.
const sections = computed(() => {
  const list = [...store.blocks.filter((b) => b.enabled !== false)];
  if (!previewEnabled.value || !services.value.length) return list;
  const index = list.findIndex((b) => b.type === 'hero') + 1;
  return [
    ...list.slice(0, index),
    { id: 'catalogue', type: 'catalogue' as const },
    ...list.slice(index),
  ];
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
    if (!signal?.aborted) catalogueError.value = true;
  }
}
onMounted(() => store.fetchPublic());
watch(
  previewEnabled,
  (visible, _, cleanup) => {
    if (!visible) return;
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
      :data-motion="b.type === 'catalogue' || b.payload.motion !== false ? 'on' : 'off'"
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
          <RouterLink class="all-link" to="/services">Весь прайс</RouterLink>
        </div>
        <div class="service-grid">
          <article
            v-for="(s, i) in services"
            :key="s.id"
            class="service-row"
            :style="{ '--step': i % 4 }"
          >
            <RouterLink :to="{ path: '/services', hash: '#cat-' + s.slug }">
              <div v-if="s.imageUrl" class="service-photo">
                <img :src="s.imageUrl" loading="lazy" alt="" />
              </div>
              <h3 class="service-row__name">
                <span v-if="s.icon">{{ s.icon }} </span>{{ s.name }}
              </h3>
              <div class="service-row__meta">
                <span>{{ s.count }}</span
                ><span v-if="s.price">{{ s.price }}</span>
              </div>
            </RouterLink>
          </article>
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
            <div
              v-if="isKnownAdvantageIcon(item.icon)"
              class="feature-icon"
              aria-hidden="true"
              v-html="renderAdvantageIcon(item.icon, 30)"
            />
            <div v-else-if="item.icon" class="feature-icon">{{ item.icon }}</div>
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
        <BookingLink v-if="site.settings.cta.showInCtaStripBlock" class="cta-strip__btn" />
      </div>
    </section>
    <div v-if="store.error || catalogueError" class="container retry" role="alert">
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
