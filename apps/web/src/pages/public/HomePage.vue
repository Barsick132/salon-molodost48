<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useSiteStore } from '@/stores/site';
import { useBlocksStore } from '@/stores/blocks';
import { api } from '@/api/client';
import { renderAdvantageIcon, isKnownAdvantageIcon } from '@/utils/advantage-icons';
import { countServices, type ServiceCategorySummary } from '@/types/services';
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

function secondaryLink(target: string) {
  const href = target === '#' ? site.settings.cta.url : target;
  return href &&
    href !== '#' &&
    (site.settings.pages.servicesEnabled || !/^\/services(?:[/?#]|$)/.test(href))
    ? href
    : undefined;
}

function scrollNext(event: MouseEvent) {
  const section = (event.currentTarget as HTMLElement).closest('section')?.nextElementSibling;
  section?.scrollIntoView({
    behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
  });
}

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
      :class="
        b.type === 'hero'
          ? ['hero', 'hero--' + b.payload.textAlign, 'hero--h-' + b.payload.textAlignHorizontal]
          : b.type === 'catalogue'
            ? 'services'
            : b.type
      "
      :data-h-align="b.type === 'hero' ? b.payload.textAlignHorizontal : undefined"
    >
      <template v-if="b.type === 'hero'">
        <div
          v-if="b.payload.imageUrl"
          class="hero__bg"
          :class="{ 'hero__bg--cover': b.payload.imageUrl === '/images/cover.webp' }"
        >
          <img :src="b.payload.imageUrl" alt="" :fetchpriority="idx === 0 ? 'high' : 'auto'" />
          <div v-if="b.payload.showOverlay" class="hero__bg-overlay"></div>
        </div>
        <div class="hero__inner container">
          <div class="hero__copy">
            <p v-if="b.payload.eyebrow" class="hero__eyebrow">{{ b.payload.eyebrow }}</p>
            <h1
              class="hero__title"
              :class="{
                'hero__title--long':
                  (
                    b.payload.titleBefore + b.payload.titleAccent ||
                    b.payload.title ||
                    site.settings.brand.name
                  ).length > 11,
              }"
            >
              <template v-if="b.payload.titleBefore || b.payload.titleAccent"
                >{{ b.payload.titleBefore }}
                <span v-if="b.payload.titleAccent">{{ b.payload.titleAccent }}</span></template
              >
              <template v-else>{{ b.payload.title || site.settings.brand.name }}</template>
            </h1>
            <p v-if="b.payload.lead" class="hero__lead">{{ b.payload.lead }}</p>
            <div class="hero__cta">
              <BookingLink v-if="site.settings.cta.showInHero" class="hero__cta-primary" />
              <a
                v-if="b.payload.secondaryCtaLabel && secondaryLink(b.payload.secondaryCtaHref)"
                class="hero__cta-secondary"
                :href="secondaryLink(b.payload.secondaryCtaHref)"
                >{{ b.payload.secondaryCtaLabel }}</a
              >
            </div>
            <RouterLink v-if="site.settings.contact.address" to="/contacts" class="hero__meta">
              <svg
                width="19"
                height="19"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="1.6"
                aria-hidden="true"
              >
                <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
                <circle cx="12" cy="10" r="2.9" />
              </svg>
              {{ site.settings.contact.address }}
            </RouterLink>
          </div>
        </div>
        <button
          v-if="b.payload.showScrollCue && idx < sections.length - 1"
          class="hero__scroll-cue"
          aria-label="Прокрутить вниз"
          @click="scrollNext"
        >
          <svg
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.5"
            aria-hidden="true"
          >
            <path d="M5 9l7 7 7-7" />
          </svg>
        </button>
      </template>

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
          <article v-for="s in services" :key="s.id" class="service-row">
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
          <article v-for="(item, i) in b.payload.items" :key="i">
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
.hero {
  position: relative;
  display: flex;
  isolation: isolate;
  align-items: center;
  min-height: clamp(30rem, 42.6vw, 49rem);
  background: var(--color-hero);
}
.hero__bg,
.hero__bg-overlay {
  position: absolute;
  inset: 0;
  z-index: -1;
}
.hero__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hero__bg--cover img {
  object-position: 55% 36%;
}
/* Keep detail in the portrait while giving the copy its own palette.
   The optional overlay extends the text backdrop on busy uploaded images. */
@media (min-width: 721px) {
  .hero__bg::before,
  .hero__bg-overlay {
    content: '';
    position: absolute;
    inset: 0;
    z-index: 0;
    background: linear-gradient(
      90deg,
      var(--color-hero) 4%,
      color-mix(in srgb, var(--color-hero) 96%, transparent) 32%,
      color-mix(in srgb, var(--color-hero) 82%, transparent) 44%,
      transparent 65%
    );
  }
  .hero__bg-overlay {
    background: linear-gradient(90deg, var(--color-hero) 40%, transparent 85%);
  }
  .hero--h-right .hero__bg::before,
  .hero--h-right .hero__bg-overlay {
    transform: scaleX(-1);
  }
  .hero--h-center .hero__bg::before {
    background: radial-gradient(ellipse, var(--color-hero) 10%, transparent 90%);
  }
  .hero--h-center .hero__bg-overlay {
    background: color-mix(in srgb, var(--color-hero) 70%, transparent);
  }
}
.hero__inner {
  display: flex;
  padding-block: clamp(3rem, 4vw, 5rem);
}
.hero__copy {
  width: 49%;
}
.hero--top {
  align-items: flex-start;
}
.hero--bottom {
  align-items: flex-end;
}
.hero--h-center .hero__inner {
  justify-content: center;
  text-align: center;
}
.hero--h-center .hero__copy {
  width: 72%;
}
.hero--h-center .hero__lead {
  margin-inline: auto;
}
.hero--h-center .hero__cta {
  justify-content: center;
}
.hero--h-right .hero__inner {
  justify-content: flex-end;
  text-align: right;
}
.hero--h-right .hero__lead {
  margin-left: auto;
}
.hero--h-right .hero__cta {
  justify-content: flex-end;
}
.hero__eyebrow {
  font-size: clamp(1.05rem, 1.38vw, 1.42rem);
  font-weight: 550;
  color: var(--color-text-primary);
}
.hero__title {
  font: 500 clamp(4.45rem, 8.8vw, 9rem)/0.98 var(--display);
  color: var(--color-hero-title);
  letter-spacing: -0.055em;
  margin: 0.2em 0 0.21em -0.035em;
}
.hero__title--long {
  font-size: clamp(3.5rem, 5.7vw, 6rem);
  line-height: 1.02;
}
.hero__title span {
  color: var(--color-link);
}
.hero__lead,
.description {
  font-size: clamp(1.04rem, 1.32vw, 1.35rem);
  line-height: 1.55;
  font-weight: 480;
  max-width: 26em;
  text-wrap: pretty;
  white-space: pre-line;
}
.hero__cta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem;
}
.hero__cta:not(:empty) {
  margin-top: clamp(1.65rem, 2.6vw, 2.8rem);
}
.hero__cta-secondary,
.all-link {
  font-weight: 650;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 1px solid currentColor;
  min-height: 3.35rem;
  padding: 0.85rem 1.8rem;
  border-radius: 3rem;
  transition: background-color 0.2s;
  color: var(--color-text-primary);
}
.hero__cta-secondary:hover,
.all-link:hover {
  background: var(--color-surface-1);
}
.hero__meta {
  display: inline-flex;
  gap: 0.5rem;
  align-items: center;
  font-size: 0.98rem;
  margin-top: clamp(1.4rem, 2.3vw, 2.8rem);
  padding-block: 0.5rem;
  color: var(--color-text-primary);
  font-weight: 550;
}
.hero__meta svg {
  flex: none;
}
.hero__meta:hover {
  text-decoration: underline;
}
.hero__scroll-cue {
  position: absolute;
  display: grid;
  place-items: center;
  left: calc(50% - 22px);
  bottom: 1rem;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  background: var(--color-bg);
}
.home > section:not(.hero),
.retry {
  padding-block: clamp(3rem, 5vw, 5.5rem);
}
h2 {
  font: 500 clamp(3.1rem, 5vw, 5.6rem)/1.02 var(--display);
  letter-spacing: -0.045em;
}
.subtitle {
  margin-bottom: 0.75rem;
}
.description {
  max-width: 44rem;
  margin-top: 0.75rem;
}
.catalogue-heading,
.booking-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
}
.all-link {
  flex: none;
  min-height: 2.8rem;
  font-size: 0.94rem;
  padding: 0.65rem 1.55rem;
}
.all-link:hover {
  background: var(--color-surface-3);
}
.service-grid,
.feature-list,
.stats-row {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: clamp(0.85rem, 1.7vw, 1.8rem);
}
.service-grid {
  margin-top: clamp(1.5rem, 2.5vw, 2.75rem);
}
.service-photo {
  border-radius: 1.15rem;
  overflow: hidden;
  aspect-ratio: 1.08;
}
.service-photo img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.45s ease;
}
.service-row a {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.service-row a:hover img {
  transform: scale(1.045);
}
.service-row h3 {
  font: 600 clamp(1.55rem, 2.15vw, 2.25rem)/1.05 var(--display);
  letter-spacing: -0.025em;
  margin: 1rem 0 0.75rem;
}
.service-row__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem;
  flex-wrap: wrap;
  font-size: 0.95rem;
  color: var(--color-text-secondary);
  margin-top: auto;
}
.service-row__meta span + span {
  font-weight: 700;
}
.stats,
.advantages {
  background: var(--color-surface-1);
}
.stats-row {
  list-style: none;
}
.stats-row strong {
  display: block;
  font: 500 3.5rem/1.15 var(--display);
}
.feature-list:not(:first-child) {
  margin-top: 2rem;
}
.feature-list h3 {
  font-size: 1.15rem;
  margin-bottom: 0.5rem;
}
.feature-list p {
  color: var(--color-text-secondary);
}
.feature-icon {
  color: var(--color-link);
  margin-bottom: 1rem;
}
.booking-row .site-action {
  flex-shrink: 0;
  max-width: 42%;
}
@media (min-width: 721px) and (max-width: 1050px) {
  .hero__copy {
    width: 52%;
  }
  .hero__bg--cover img {
    object-position: 44% center;
  }
  .hero__lead {
    max-width: 22em;
  }
  .hero__cta {
    gap: 0.65rem;
  }
  .hero__cta a {
    font-size: 0.9rem;
    padding-inline: 0.8rem;
  }
}
@media (max-width: 940px) {
  .service-grid,
  .feature-list,
  .stats-row {
    grid-template-columns: repeat(2, minmax(0, 1fr));
    row-gap: 2rem;
  }
}
@media (max-width: 720px) {
  .hero {
    flex-direction: column;
    min-height: 0;
  }
  .hero__bg {
    position: relative;
    width: 100%;
    height: clamp(16rem, 78vw, 24rem);
  }
  .hero__bg--cover img {
    object-position: 88% 32%;
  }
  .hero__bg::after {
    content: '';
    position: absolute;
    inset: 70% 0 0;
    background: linear-gradient(transparent, var(--color-hero));
  }
  .hero__bg-overlay {
    background: linear-gradient(transparent 35%, var(--color-hero));
  }
  .hero__inner {
    padding-block: 2.2rem;
  }
  .hero__bg + .hero__inner {
    padding-top: 0;
    margin-top: -0.35rem;
  }
  .hero .hero__copy {
    width: 100%;
  }
  .hero__title {
    font-size: clamp(3.1rem, 16.8vw, 6rem);
    margin-block: 0.18em 0.24em;
  }
  .hero__title--long {
    font-size: clamp(2.45rem, 11vw, 4.5rem);
  }
  .hero__lead,
  .hero__eyebrow {
    font-size: 1rem;
  }
  .hero__cta {
    gap: 0.6rem;
  }
  .hero__cta a {
    font-size: 0.94rem;
    padding: 0.8rem 1rem;
    min-height: 3.15rem;
  }
  .hero__meta {
    margin-top: 1rem;
    font-size: 0.92rem;
  }
  .hero:has(.hero__scroll-cue) {
    padding-bottom: 2.75rem;
  }
  .catalogue-heading,
  .booking-row {
    align-items: flex-start;
    flex-direction: column;
    gap: 1rem;
  }
  .all-link {
    min-height: 44px;
    padding: 0.45rem 0;
    border: none;
    border-radius: 0;
    text-decoration: underline;
    text-underline-offset: 5px;
  }
  .service-row__meta {
    font-size: 0.875rem;
    gap: 0.25rem 0.5rem;
  }
  .service-row h3 {
    font-size: clamp(1.2rem, 5.4vw, 1.7rem);
  }
  .service-photo {
    border-radius: 0.7rem;
  }
  .service-grid {
    margin-top: 1rem;
  }
  .booking-row .site-action {
    max-width: 100%;
  }
}
@media (max-width: 420px) {
  .hero__cta a {
    padding-inline: 0.85rem;
    font-size: 0.88rem;
  }
  .feature-list,
  .service-grid {
    grid-template-columns: 1fr;
  }
  .service-row h3 {
    font-size: 1.8rem;
  }
  .service-photo {
    aspect-ratio: 1.4;
  }
}
@media (max-width: 360px) {
  .hero__cta a {
    width: 100%;
  }
}
</style>
