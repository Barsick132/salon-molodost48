<script setup lang="ts">
/**
 * HomePage — block-driven landing.
 *
 * Pulls enabled blocks from /api/blocks (cached 30s on the server) and renders
 * each one by `type`. The services preview is always rendered after the
 * advantages block (when services page is enabled) — it's data, not content.
 */
import { onMounted, ref, computed, useTemplateRef } from 'vue';
import { useSiteStore } from '@/stores/site';
import { useBlocksStore, type BlockBase } from '@/stores/blocks';
import type { BlockPayloadByType } from '@molodost/shared';
import { api } from '@/api/client';
import {
  isKnownAdvantageIcon,
  renderAdvantageIcon as _renderAdvantageIcon,
} from '@/utils/advantage-icons';
import type { ServiceCategorySummary } from '@/types/services';

type HeroPayload = BlockPayloadByType['hero'];
type StatsPayload = BlockPayloadByType['stats'];
type AdvantagesPayload = BlockPayloadByType['advantages'];
type CtaStripPayload = BlockPayloadByType['cta-strip'];
type StatItem = StatsPayload['items'][number];
type AdvantageItem = AdvantagesPayload['items'][number];

const site = useSiteStore();
const blocksStore = useBlocksStore();

const blocks = computed(() => blocksStore.blocks);

// ----- services preview -----
const servicesLive = ref<ServiceCategorySummary[]>([]);
const servicesLoading = ref(true);

const categoryPreviews = computed(() =>
  servicesLive.value.map((cat) => {
    const items = cat.services.filter((s) => s.priceFrom != null).map((s) => s.priceFrom as number);
    const minPrice = items.length ? Math.min(...items) : 0;
    return {
      name: cat.name,
      icon: cat.icon,
      count: `${cat.services.length} ${cat.services.length === 1 ? 'услуга' : cat.services.length < 5 ? 'услуги' : 'услуг'}`,
      from: minPrice ? `от ${minPrice.toLocaleString('ru-RU')} ₽` : '—',
    };
  }),
);

const showServicesSection = computed(
  () =>
    site.settings.loaded &&
    site.settings.pages.servicesEnabled &&
    site.settings.pages.homeServicesSectionEnabled,
);

// The hero's secondary CTA is currently used as the "Услуги и цены"
// link from the admin. Hide it whenever the Services module is off so
// the landing page never deep-links to a disabled page.
const secondaryCtaHiddenByServices = computed(() => {
  // We only suppress the CTA when it points to /services. Other links
  // (e.g. /contacts) are unaffected.
  const hero = blocks.value.find(isHero);
  const href = hero ? heroPayload(hero).secondaryCtaHref : '';
  const pointsAtServices = href === '/services' || href.startsWith('/services/');
  return pointsAtServices && !site.settings.pages.servicesEnabled;
});

// Find index where to insert services — after the advantages block (if any),
// otherwise after stats. If no blocks at all, services goes first.
const servicesInsertAfter = computed(() => {
  const list = blocks.value;
  if (!list.length) return -1;
  const idx = list.findIndex((b) => b.type === 'advantages');
  if (idx === -1) {
    const statsIdx = list.findIndex((b) => b.type === 'stats');
    return statsIdx === -1 ? list.length - 1 : statsIdx;
  }
  return idx;
});

function isHero(b: BlockBase): b is BlockBase & { payload: HeroPayload } {
  return b.type === 'hero';
}
function isStats(b: BlockBase): b is BlockBase & { payload: StatsPayload } {
  return b.type === 'stats';
}
function isAdvantages(b: BlockBase): b is BlockBase & { payload: AdvantagesPayload } {
  return b.type === 'advantages';
}
function isCtaStrip(b: BlockBase): b is BlockBase & { payload: CtaStripPayload } {
  return b.type === 'cta-strip';
}

// Helpers to safely pull items from a block's payload in templates (vue-tsc-friendly).
// All casts are gone — the type guards narrow `payload` to the right shape.
const statsItems = (b: BlockBase): StatItem[] => (isStats(b) ? b.payload.items : []);
const advItems = (b: BlockBase): AdvantageItem[] => (isAdvantages(b) ? b.payload.items : []);
const advPayload = (b: BlockBase): AdvantagesPayload =>
  isAdvantages(b) ? b.payload : { title: '', subtitle: '', description: '', items: [] };

const EMPTY_HERO: HeroPayload = {
  eyebrow: '',
  titleBefore: '',
  titleAccent: '',
  title: '',
  lead: '',
  secondaryCtaLabel: '',
  secondaryCtaHref: '',
  imageUrl: '',
  textAlign: 'center',
  showScrollCue: true,
  showOverlay: true,
  textAlignHorizontal: 'center',
};
const heroPayload = (b: BlockBase): HeroPayload => (isHero(b) ? b.payload : EMPTY_HERO);

const EMPTY_CTA: CtaStripPayload = { eyebrow: '', title: '', lead: '' };
const ctaPayload = (b: BlockBase): CtaStripPayload => (isCtaStrip(b) ? b.payload : EMPTY_CTA);

// Map semantic icon names → inline SVG path fragments.
// Admins edit the icon by typing a short keyword: tag / shield / clock / coffee / star / etc.
// Implementation lives in @/utils/advantage-icons.
const renderAdvantageIcon = _renderAdvantageIcon;
function isKnownIcon(key: string): boolean {
  return isKnownAdvantageIcon(key);
}

// Map a hero block's CTA href → the actual link.
// If admin left the href empty / '#', fall back to the central CTA URL
// from site.settings.cta (single source of truth for booking).
function resolveCta(href: string): string {
  if (!href || href === '#') return site.settings.cta.url || '#';
  return href;
}

// Scroll cue handler — find the first non-hero block under .home
// and smooth-scroll to it. Accounts for the sticky header so the
// target isn't hidden underneath it on landing. Header offset is
// resolved at call time from `--header-height` (see main.css) so the
// scroll math always matches the rendered header.
function getHeaderOffset(): number {
  if (typeof window === 'undefined') return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--header-height');
  const px = parseFloat(raw);
  return Number.isFinite(px) && px > 0 ? px : 64;
}

function scrollPastHero() {
  const headerOffset = getHeaderOffset();
  const root = document.querySelector('.home');
  if (!root) {
    window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'smooth' });
    return;
  }
  // Sections directly under .home (v-for renders <section> at this level).
  const sections = root.querySelectorAll<HTMLElement>(':scope > section');
  for (const target of Array.from(sections)) {
    if (target.classList.contains('hero')) continue;
    const rect = target.getBoundingClientRect();
    const targetY = window.scrollY + rect.top - headerOffset;
    window.scrollTo({ top: Math.max(0, targetY), behavior: 'smooth' });
    return;
  }
  // No following block — at least skip past the hero so the cue feels responsive.
  window.scrollBy({ top: window.innerHeight * 0.85, behavior: 'smooth' });
}

// Always fetch services on mount, independent of whether the visibility flags
// have loaded yet. If the section ends up disabled we still waste one HTTP
// round-trip, but we never get stuck in a skeleton forever.
const servicesFetched = ref(false);
async function loadServices() {
  if (servicesFetched.value) return;
  servicesFetched.value = true;
  try {
    const res = await api<{ categories: ServiceCategorySummary[] }>('/services');
    servicesLive.value = res.categories;
  } catch {
    /* keep empty */
  } finally {
    servicesLoading.value = false;
  }
}

onMounted(async () => {
  await Promise.all([blocksStore.fetchPublic(), loadServices()]);
});

// ----- hero overlay: samples the photo and chooses a gradient + text tone -----
const heroImageUrl = computed(() => {
  const hero = blocks.value.find(isHero);
  return hero ? (heroPayload(hero).imageUrl ?? null) : null;
});
</script>

<template>
  <div class="home">
    <!-- ============== BLOCKS ============== -->
    <template v-for="(b, idx) in blocks" :key="b.id">
      <!-- ===== HERO ===== -->
      <section
        v-if="isHero(b)"
        :class="[
          'hero',
          `hero--${heroPayload(b).textAlign || 'center'}`,
          `hero--h-${heroPayload(b).textAlignHorizontal || 'center'}`,
        ]"
        :data-h-align="heroPayload(b).textAlignHorizontal || 'center'"
      >
        <div v-if="heroPayload(b).imageUrl" class="hero__bg">
          <img :src="heroPayload(b).imageUrl" alt="" />
          <div
            v-if="heroPayload(b).showOverlay !== false"
            class="hero__bg-overlay"
            aria-hidden="true"
          ></div>
        </div>
        <div class="hero__inner container">
          <div v-if="heroPayload(b).eyebrow" class="hero__eyebrow">
            {{ heroPayload(b).eyebrow }}
          </div>
          <h1 class="hero__title">
            <span v-if="heroPayload(b).titleBefore" class="hero__title-before">{{
              heroPayload(b).titleBefore
            }}</span
            ><span
              v-if="heroPayload(b).titleBefore && heroPayload(b).titleAccent"
              aria-hidden="true"
              class="hero__title-sep"
            >
            </span
            ><span v-if="heroPayload(b).titleAccent" class="hero__title-accent">{{
              heroPayload(b).titleAccent
            }}</span>
            <span
              v-if="
                !heroPayload(b).titleBefore && !heroPayload(b).titleAccent && heroPayload(b).title
              "
              class="hero__title-before"
              >{{ heroPayload(b).title }}</span
            >
          </h1>
          <p v-if="heroPayload(b).lead" class="hero__lead">{{ heroPayload(b).lead }}</p>
          <div class="hero__cta">
            <a
              v-if="site.settings.cta.label && site.settings.cta.showInHero"
              :href="site.settings.cta.url"
              class="hero__cta-primary"
            >
              {{ site.settings.cta.label }}
            </a>
            <a
              v-if="heroPayload(b).secondaryCtaLabel && !secondaryCtaHiddenByServices"
              :href="resolveCta(heroPayload(b).secondaryCtaHref)"
              class="hero__cta-secondary"
            >
              {{ heroPayload(b).secondaryCtaLabel }} →
            </a>
          </div>

          <!-- Micro-context line under the buttons: gives the visitor
               a single-glance answer to «where and when» before they
               click anything. Low-contrast on purpose. -->
          <p v-if="site.settings.loaded && site.settings.contact.address" class="hero__meta">
            <template v-if="site.settings.contact.address">
              <span class="hero__meta-dot" aria-hidden="true">·</span>
              {{ site.settings.contact.address }}
            </template>
            <!-- Working hours are intentionally NOT shown in the hero
                 banner — the operator asked to keep this line for the
                 address only. The full schedule is on /contacts. -->
          </p>
        </div>
        <a
          v-if="heroPayload(b).showScrollCue"
          href="#"
          class="hero__scroll-cue"
          @click.prevent="scrollPastHero"
          aria-label="Прокрутить вниз"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none">
            <path
              d="M6 9l6 6 6-6"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </a>
      </section>

      <!-- ===== STATS ===== -->
      <section v-else-if="isStats(b)" class="stats">
        <div class="container">
          <ul class="stats-row">
            <li v-for="(s, i) in statsItems(b)" :key="i" class="stats-cell">
              <span class="stats-cell__value" aria-hidden="true">{{ s.value }}</span>
              <span class="stats-cell__divider" aria-hidden="true" />
              <span class="stats-cell__label">
                <span class="stats-cell__index">0{{ i + 1 }}</span>
                {{ s.label }}
              </span>
            </li>
          </ul>
        </div>
      </section>

      <!-- ===== ADVANTAGES ===== -->
      <section v-else-if="isAdvantages(b)" class="advantages">
        <div class="container">
          <div
            v-if="advPayload(b).title || advPayload(b).subtitle || advPayload(b).description"
            class="section-head section-head--center advantages__head"
          >
            <div v-if="advPayload(b).subtitle" class="section-tag">
              {{ advPayload(b).subtitle }}
            </div>
            <h2 v-if="advPayload(b).title" class="section-title">{{ advPayload(b).title }}</h2>
            <p v-if="advPayload(b).description" class="section-lead">
              {{ advPayload(b).description }}
            </p>
          </div>
          <div class="feature-list">
            <article v-for="(a, i) in advItems(b)" :key="i" class="feature-row">
              <span class="feature-row__num">{{ String(i + 1).padStart(2, '0') }}</span>
              <div
                class="feature-row__icon"
                v-html="isKnownIcon(a.icon) ? renderAdvantageIcon(a.icon, 26) : ''"
              />
              <div class="feature-row__body">
                <h3 class="feature-row__title">{{ a.title }}</h3>
                <p class="feature-row__text">{{ a.description }}</p>
              </div>
              <span class="feature-row__deco" aria-hidden="true"></span>
            </article>
          </div>
        </div>
      </section>

      <!-- ===== CTA STRIP ===== -->
      <section v-else-if="isCtaStrip(b)" class="cta-strip">
        <div class="container">
          <div class="cta-strip__inner">
            <div class="cta-strip__text">
              <div v-if="ctaPayload(b).eyebrow" class="eyebrow">{{ ctaPayload(b).eyebrow }}</div>
              <h2>{{ ctaPayload(b).title }}</h2>
              <p v-if="ctaPayload(b).lead">{{ ctaPayload(b).lead }}</p>
            </div>
            <a
              v-if="site.settings.cta.label && site.settings.cta.showInCtaStripBlock"
              :href="site.settings.cta.url"
              class="cta-strip__btn"
            >
              {{ site.settings.cta.label }} →
            </a>
          </div>
        </div>
      </section>

      <!-- ===== SERVICES (inserted after advantages/stats) ===== -->
      <section
        v-if="site.settings.loaded && showServicesSection && idx === servicesInsertAfter"
        class="services"
      >
        <div class="container services__inner">
          <div class="section-head section-head--center">
            <div class="section-tag">{{ site.settings.servicesSection.subtitle || 'Услуги' }}</div>
            <h2 class="section-title">
              {{ site.settings.servicesSection.title || 'Полный спектр.' }}
            </h2>
            <p v-if="site.settings.servicesSection.description" class="section-lead">
              {{ site.settings.servicesSection.description }}
            </p>
          </div>

          <div v-if="servicesLoading" class="service-grid service-grid--loading">
            <div v-for="i in 5" :key="i" class="service-row service-row--skeleton">
              <div class="service-row__num">--</div>
              <div class="service-row__name">Загружаем…</div>
              <div class="service-row__meta"><span class="service-row__count">—</span></div>
            </div>
          </div>
          <div v-else-if="categoryPreviews.length" class="service-grid">
            <article v-for="(s, i) in categoryPreviews" :key="s.name" class="service-row">
              <div class="service-row__num">{{ String(i + 1).padStart(2, '0') }}</div>
              <div class="service-row__name">
                <span v-if="s.icon" class="service-row__icon">{{ s.icon }}</span>
                {{ s.name }}
              </div>
              <div class="service-row__meta">
                <span class="service-row__count">{{ s.count }}</span>
                <span class="service-row__dot">·</span>
                <span class="service-row__price">{{ s.from }}</span>
              </div>
              <a href="/services" class="service-row__arrow" aria-label="Подробнее">
                <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                  <path
                    d="M3 8h10M9 4l4 4-4 4"
                    stroke="currentColor"
                    stroke-width="1.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                </svg>
              </a>
            </article>
          </div>

          <div class="services-cta">
            <a href="/services" class="all-link">
              Все услуги и цены
              <svg width="14" height="14" viewBox="0 0 14 14" fill="none">
                <path
                  d="M3 7h8M8 4l3 3-3 3"
                  stroke="currentColor"
                  stroke-width="1.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                />
              </svg>
            </a>
          </div>
        </div>
      </section>
    </template>

    <!-- Empty-state hint for first-time visitors -->
    <div v-if="!blocksStore.loading && blocks.length === 0" class="empty-state">
      <div class="container">
        <h1>Скоро здесь появится ваш сайт</h1>
        <p>Откройте админку → Блоки лендинга, чтобы добавить первый блок.</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.home {
  padding-bottom: 0;
}

/* ============ HERO (full-bleed) ============ */
/* All sections get a scroll offset so scrollIntoView / scrollTo
   don't tuck the target underneath the sticky header. The value
   resolves from `--header-height` in main.css so we always match
   the rendered SiteHeader height. */
.home > section {
  scroll-margin-top: var(--header-height);
}

.hero {
  position: relative;
  width: 100%;
  min-height: 78vh;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  overflow: hidden;
  background: var(--color-bg);
}
/* Vertical anchor — deliberately large padding so the choice is
   obvious even on tall viewports (where 78vh gives lots of room
   to spread out). A decorative accent line marks the anchor edge
   so the eye reads the layout as 'intentionally placed', not just
   'roughly centered'. */
/* Vertical anchor — on wide viewports the inner block fills half
   the hero so the placement is visually unmistakable. The text
   itself is centred *inside that block* (not glued to its top or
   bottom edge), giving the editorial layouts a generous,
   intentional feel. A decorative accent line marks the inner
   edge of the block (top mode: line at the top of the block;
   bottom mode: line at the bottom). On mobile / short viewports
   the block collapses to a sensible min-height so we don't get
   a giant empty block above the nav. */
.hero--top {
  justify-content: flex-start;
}
.hero--top .hero__inner {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  min-height: 55vh;
  padding: 5rem clamp(1.5rem, 6vw, 5rem);
  padding-top: 6rem;
}
.hero--top .hero__inner::before {
  content: '';
  position: absolute;
  top: 4rem;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(
    90deg,
    var(--color-accent) 0%,
    var(--color-accent) 30%,
    transparent 100%
  );
  opacity: 0.7;
}

.hero--center {
  justify-content: center;
}
.hero--center .hero__inner {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  padding: 3rem 0;
}
/* Center-mode decorative tick marks removed — felt busy and
   served no real purpose once the headline has its own rhythm. */

.hero--bottom {
  justify-content: flex-end;
}
.hero--bottom .hero__inner {
  position: relative;
  display: flex;
  flex-direction: column;
  justify-content: center;
  width: 100%;
  min-height: 55vh;
  padding: 5rem clamp(1.5rem, 6vw, 5rem);
  padding-bottom: 6rem;
}
.hero--bottom .hero__inner::after {
  content: '';
  position: absolute;
  bottom: 4rem;
  left: 0;
  right: 0;
  height: 2px;
  background: linear-gradient(
    90deg,
    transparent 0%,
    var(--color-accent) 70%,
    var(--color-accent) 100%
  );
  opacity: 0.7;
}

/* Horizontal alignment. .hero is a flex column, so cross-axis (horizontal)
   is controlled via align-self on the .hero__inner child. */
.hero--h-left .hero__inner {
  align-self: flex-start;
  /* Side gutter scales with the viewport but caps at 7rem so the
     column doesn't drift inboard on ultrawide monitors. The old
     formula (100vw - 1280px)/2 + 1.5rem pushed the column over
     340px from the left edge on a 1920 screen, which made the
     editorial layout feel orphaned. 6vw maxes at ~115px on
     1920, ~150px on 2560, with a 1.5rem floor for tiny screens. */
  margin-left: clamp(1.5rem, 6vw, 7rem);
  margin-right: 1.5rem;
  max-width: 600px;
  text-align: left;
}
.hero--h-center .hero__inner {
  align-self: center;
  margin-left: auto;
  margin-right: auto;
  max-width: 880px;
  text-align: center;
}
.hero--h-right .hero__inner {
  align-self: flex-end;
  margin-right: clamp(1.5rem, 6vw, 7rem);
  margin-left: 1.5rem;
  max-width: 600px;
  text-align: right;
}

.hero__bg {
  position: absolute;
  inset: 0;
  z-index: 0;
}
.hero__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  /* Subject (woman's face + hair) sits in the upper-right third of the photo;
     center-cropping shows empty wall on the left and crops the head on
     tall viewports. Anchor to ~30% horizontally and ~25% vertically so the
     face is always visible regardless of viewport aspect. */
  object-position: 30% 25%;
  /* gentle zoom-in over 12s on first paint */
  animation: heroZoom 14s ease-out both;
}
@keyframes heroZoom {
  from {
    transform: scale(1.05);
  }
  to {
    transform: scale(1);
  }
}
.hero__bg-overlay {
  position: absolute;
  inset: 0;
  /* Fixed 2-layer black gradient: dense at the bottom (for CTAs),
     softer at the top (for the eyebrow + nav). */
  background:
    linear-gradient(0deg, rgba(0, 0, 0, 0.85) 0%, rgba(0, 0, 0, 0) 100%),
    linear-gradient(180deg, rgba(0, 0, 0, 0.5) 0%, rgba(0, 0, 0, 0) 30%);
  z-index: 1;
  pointer-events: none;
}

.hero__inner {
  position: relative;
  z-index: 2;
  display: flex;
  flex-direction: column;
  justify-content: center;
  text-align: center;
  color: #fff;
  /* max-width is set per horizontal mode (h-left/right: 600,
     h-center: 880). No padding here — each vertical mode sets
     its own so the block has consistent inner padding in every
     layout. */
}
/* Vertical alignment tweaks only — horizontal alignment is handled
   by .hero--h-* rules above. */

.hero__eyebrow {
  display: inline-block;
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.22em;
  color: var(--color-accent);
  margin-bottom: 0.85rem;
  font-weight: 600;
  text-shadow: 0 1px 3px rgba(0, 0, 0, 0.4);
}
/* No decorative bits around the eyebrow: no border-left/right
   for editorial modes, no ::after gradient underline. The text
   alone carries the eyebrow — adding bars next to it felt busy. */

.hero__title {
  font-family: var(--font-display);
  /* Bigger headline: editorial scale for the center mode. clamp()
     keeps mobile (3rem) and desktop (5rem) both strong. */
  font-size: clamp(3rem, 7vw, 5rem);
  font-weight: 600;
  letter-spacing: -0.03em;
  line-height: 1.04;
  margin: 0 auto 1.1rem;
  color: #fff;
  text-shadow: 0 2px 18px rgba(0, 0, 0, 0.5);
  text-wrap: balance;
  overflow-wrap: break-word;
  /* Cap the line length so a long titleBefore + titleAccent pair stays
     on two readable lines instead of breaking the word in half. */
  max-width: 16ch;
}
/* Narrower, calmer title on left/right editorial modes. */
.hero--h-left .hero__title,
.hero--h-right .hero__title {
  /* Bumped from 640 → 780px so a 4rem headline with two segments
     («…не возраст.» + «Это состояние.») fits without overflowing.
     Combined with text-wrap: balance, the wrap looks intentional
     rather than awkwardly mid-phrase. */
  font-size: clamp(2.6rem, 5.2vw, 4rem);
  margin: 0 0 1rem;
  max-width: 780px;
  text-wrap: balance;
  overflow-wrap: break-word;
}
/* The literal space between titleBefore and titleAccent. We render
   it as a real element (rather than relying on inline whitespace,
   which Vue collapses) so the wrap point is *between* the two halves
   of the headline, never mid-phrase inside one of them. */
.hero__title-sep {
  display: inline;
  white-space: pre;
}
.hero--h-left .hero__title {
  margin-left: 0;
  margin-right: auto;
}
.hero--h-right .hero__title {
  margin-left: auto;
  margin-right: 0;
}
.hero__title-before {
  display: inline;
  /* Brand name stands in upright roman — italic is reserved for the
     closing accent ("состояние"). One italic per headline. */
  font-style: normal;
  /* Guarantee a visible gap between titleBefore and titleAccent.
     `white-space: pre` on hero__title-sep is correct in theory but
     some browsers collapse a single trailing/leading space when
     adjacent spans change the font-style; an explicit margin makes
     the gap visible on every render. */
  margin-right: 0.35em;
}
.hero__title-accent {
  display: inline;
  font-style: italic;
  font-weight: 500;
  /* Solid accent colour — no background-clip:text, no gradient.
     Earlier gradient filled glyphs unevenly (especially on
     italic glyphs with thin strokes), producing visible clipping
     artifacts at the edges of letters. Plain colour paints every
     pixel of every glyph correctly. */
  color: var(--color-accent);
}
.hero__title-after {
  display: inline;
}

.hero__lead {
  font-size: clamp(1rem, 1.6vw, 1.2rem);
  line-height: 1.55;
  color: rgba(255, 255, 255, 0.85);
  margin: 0 auto 1.4rem;
  max-width: 580px;
  text-shadow: 0 1px 6px rgba(0, 0, 0, 0.45);
}
.hero--h-left .hero__lead,
.hero--h-right .hero__lead {
  font-size: clamp(0.95rem, 1.4vw, 1.1rem);
  line-height: 1.55;
  margin: 0 0 1.3rem;
  max-width: 480px;
}
.hero--h-left .hero__lead {
  margin-left: 0;
  margin-right: auto;
}
.hero--h-right .hero__lead {
  margin-left: auto;
  margin-right: 0;
}

.hero__cta {
  display: flex;
  gap: 0.85rem;
  flex-wrap: wrap;
  justify-content: center;
  margin-bottom: 1rem;
}
.hero--h-left .hero__cta {
  justify-content: flex-start;
  margin-left: 0;
  margin-right: auto;
}
.hero--h-right .hero__cta {
  justify-content: flex-end;
  margin-left: auto;
  margin-right: 0;
}
.hero__cta-primary {
  display: inline-flex;
  align-items: center;
  padding: 0.95rem 1.9rem;
  background: var(--color-accent);
  color: #fff;
  font-weight: 600;
  border-radius: var(--radius-md);
  text-decoration: none;
  font-size: 1rem;
  border: 1px solid var(--color-accent);
  transition:
    background 0.15s ease,
    transform 0.15s ease;
  box-shadow: 0 8px 24px -10px rgba(225, 29, 72, 0.6);
}
.hero__cta-primary:hover {
  background: var(--color-accent-hover);
  transform: translateY(-1px);
}
.hero__cta-secondary {
  display: inline-flex;
  align-items: center;
  padding: 0.95rem 1.6rem;
  background: rgba(255, 255, 255, 0.06);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  color: #fff;
  font-weight: 600;
  border-radius: var(--radius-md);
  border: 1px solid rgba(255, 255, 255, 0.25);
  text-decoration: none;
  font-size: 1rem;
  transition:
    background 0.15s ease,
    border-color 0.15s ease;
}
.hero__cta-secondary:hover {
  background: rgba(255, 255, 255, 0.12);
  border-color: rgba(255, 255, 255, 0.5);
}

/* Micro-context under the CTAs: small, low-contrast, almost whispered.
   Sits on its own line so it never competes with the buttons. */
.hero__meta {
  margin: 0.5rem 0 0;
  font-size: 0.82rem;
  line-height: 1.4;
  color: rgba(255, 255, 255, 0.55);
  letter-spacing: 0.01em;
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem 0.6rem;
  align-items: baseline;
  justify-content: center;
  text-shadow: 0 1px 4px rgba(0, 0, 0, 0.45);
}
.hero--h-left .hero__meta {
  justify-content: flex-start;
}
.hero--h-right .hero__meta {
  justify-content: flex-end;
}
.hero__meta-dot {
  /* Plain middle-dot separator between address and working hours.
     Same colour as the muted meta text, not accent — keeps the
     row visually flat, no decorative beat. */
  color: inherit;
  opacity: 0.5;
  margin-right: 0.4rem;
  font-weight: 400;
}

.hero__scroll-cue {
  position: absolute;
  bottom: 1.5rem;
  left: 50%;
  transform: translateX(-50%);
  color: rgba(255, 255, 255, 0.7);
  width: 44px;
  height: 44px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  border: 1px solid rgba(255, 255, 255, 0.2);
  text-decoration: none;
  animation: cueBounce 2.4s ease-in-out infinite;
  z-index: 1;
}
.hero__scroll-cue:hover {
  color: #fff;
  border-color: rgba(255, 255, 255, 0.5);
}
@keyframes cueBounce {
  0%,
  100% {
    transform: translate(-50%, 0);
  }
  50% {
    transform: translate(-50%, 6px);
  }
}

@media (max-width: 700px) {
  .hero {
    min-height: 70vh;
  }

  /* Force horizontal centering on mobile. There isn't room for a
     600px editorial column on a phone, so left/right modes snap to
     centred layout. Vertical (top/center/bottom) is preserved —
     the editor can still anchor the text to the top or bottom of
     the hero even on mobile. */
  .hero--h-left .hero__inner,
  .hero--h-right .hero__inner,
  .hero--h-center .hero__inner {
    align-self: center;
    margin-left: auto;
    margin-right: auto;
    /* On a 360px phone, max-width: 720px was 2x the viewport — the
       inner block ended up wider than the screen and the headline
       spilled out the right side. cap at 100% of the parent so the
       column never exceeds the viewport, regardless of the editor's
       desktop max-width setting. */
    max-width: min(720px, 100%);
    width: 100%;
    box-sizing: border-box;
    text-align: center;
    padding: 3rem 1.25rem;
  }

  /* Mobile headline: cap at 2.5rem so it always fits a 360px viewport
     with breathing room on both sides. 9vw gives a smooth scale from
     360px (32.4px) up to 700px (48px, where the desktop clamp takes
     over via max-width: min(720px, 100%)). */
  .hero__title {
    font-size: clamp(1.75rem, 9vw, 2.5rem);
  }
  .hero--h-left .hero__title,
  .hero--h-right .hero__title {
    font-size: clamp(1.6rem, 7.5vw, 2.1rem);
  }

  /* Editorial accent lines shrink / hide on small screens —
     they look elegant on a wide hero but noisy on a phone. */
  .hero--top .hero__inner::before,
  .hero--bottom .hero__inner::after {
    height: 1px;
    opacity: 0.5;
  }
  .hero--top .hero__inner::before {
    top: 2rem;
  }
  .hero--bottom .hero__inner::after {
    bottom: 2rem;
  }
  /* Tick marks override removed along with desktop rule */

  /* Shrink the half-screen block on mobile — 55vh of a 700px tall
     phone is too much. Cap at a more reasonable 50vh but allow it
     to be smaller if the content is short. */
  .hero--top .hero__inner,
  .hero--bottom .hero__inner {
    min-height: 45vh;
    padding-top: 5rem;
    padding-bottom: 5rem;
  }

  /* CTAs go full-width on mobile so they're easier to tap. */
  .hero--h-left .hero__cta,
  .hero--h-right .hero__cta {
    justify-content: center;
  }
  .hero__cta-primary,
  .hero__cta-secondary {
    flex: 1 1 auto;
    justify-content: center;
  }

  .hero__bg img {
    object-position: 50% 30%;
  }
}
@media (min-aspect-ratio: 16/9) {
  /* Wide desktop monitors get the strongest upward crop so the head
     isn't clipped against the top edge. */
  .hero__bg img {
    object-position: 28% 22%;
  }
}
@media (min-aspect-ratio: 21/9) {
  .hero__bg img {
    object-position: 24% 20%;
  }
}

/* ============ STATS (typographic row, no card backgrounds) ============
   Each figure is a giant italic serif number (Cormorant Garamond
   Italic, our brand wordmark font) sitting above a slim label.
   Cells are separated by hairline vertical rules so the row reads
   as one cohesive band but every figure still has its own column.
   On phones (<480px) the row collapses to a 2x2 grid and the
   vertical rules become horizontal separators. */
.stats {
  padding: 2.5rem 0 3rem;
}
.stats-row {
  list-style: none;
  margin: 0;
  padding: 1rem 0;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
  gap: 0;
}
.stats-cell {
  position: relative;
  padding: 1.4rem 1.2rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
  gap: 0.65rem;
}
/* Hairline divider between cells, fades at the ends so it doesn't
   start abruptly against the rounded container. */
.stats-cell + .stats-cell::before {
  content: '';
  position: absolute;
  left: 0;
  top: 1.2rem;
  bottom: 1.2rem;
  width: 1px;
  background: linear-gradient(
    180deg,
    transparent 0%,
    var(--color-border-strong) 30%,
    var(--color-border-strong) 70%,
    transparent 100%
  );
}
.stats-cell__value {
  font-family: var(--font-brand);
  font-style: italic;
  font-weight: 500;
  font-size: clamp(2.8rem, 6vw, 4.6rem);
  line-height: 1;
  letter-spacing: -0.04em;
  color: var(--color-text-primary);
  /* Lining numerals + tabular figures so 4-digit values don't
     reflow when the number changes. */
  font-feature-settings: 'lnum' 1, 'tnum' 1;
  transition: color 220ms var(--ease-out, ease);
}
.stats-cell:hover .stats-cell__value {
  color: var(--color-accent);
}
.stats-cell__divider {
  display: block;
  width: 28px;
  height: 1px;
  background: var(--color-accent);
  opacity: 0.7;
}
.stats-cell__label {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.78rem;
  line-height: 1.4;
  color: var(--color-text-secondary);
  letter-spacing: 0.08em;
  text-transform: uppercase;
  max-width: 18ch;
}
.stats-cell__index {
  font-size: 0.66rem;
  letter-spacing: 0.22em;
  color: var(--color-text-muted);
  font-weight: 500;
}
@media (max-width: 480px) {
  /* Collapse to 2x2 grid; the dividers become horizontal rules
     that sit below each row pair. */
  .stats-row {
    grid-template-columns: 1fr 1fr;
    gap: 1.6rem 0;
  }
  .stats-cell + .stats-cell::before {
    display: none;
  }
  .stats-cell:nth-child(2n)::after {
    content: '';
    position: absolute;
    top: 1.2rem;
    bottom: 1.2rem;
    right: -1px;
    width: 1px;
    background: var(--color-border);
  }
  .stats-cell:nth-child(n + 3)::before {
    content: '';
    position: absolute;
    left: 15%;
    right: 15%;
    top: -0.8rem;
    height: 1px;
    background: var(--color-border);
  }
  .stats-cell__value {
    font-size: clamp(2.2rem, 9vw, 3rem);
  }
}

/* ============ ADVANTAGES (feature rows) ============ */
.advantages {
  padding: 3rem 0 2rem;
}
.advantages__head {
  margin-bottom: 2rem;
}
.feature-list {
  display: flex;
  flex-direction: column;
  gap: 0;
  border-top: 1px solid var(--color-border);
}
.feature-row {
  position: relative;
  display: grid;
  grid-template-columns: 80px 60px 1fr 60px;
  align-items: center;
  gap: 1.5rem;
  padding: 2.25rem 0;
  border-bottom: 1px solid var(--color-border);
  transition: padding 0.25s var(--ease-out);
}
.feature-row:hover {
  padding-left: 1rem;
}
.feature-row__num {
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
  color: var(--color-text-muted);
  letter-spacing: 0.05em;
}
.feature-row__icon {
  display: inline-grid;
  place-items: center;
  width: 52px;
  height: 52px;
  border-radius: var(--radius-md);
  background: rgba(225, 29, 72, 0.1);
  color: var(--color-accent);
  border: 1px solid rgba(225, 29, 72, 0.18);
  transition:
    background 0.25s ease,
    color 0.25s ease,
    transform 0.25s ease;
}
.feature-row:hover .feature-row__icon {
  background: var(--color-accent);
  color: white;
  transform: rotate(-4deg) scale(1.05);
}
.feature-row__icon :deep(svg) {
  display: block;
}
.feature-row__title {
  font-family: var(--font-display);
  font-size: clamp(1.25rem, 2vw, 1.6rem);
  font-weight: 600;
  letter-spacing: -0.01em;
  margin: 0 0 0.3rem;
  color: var(--color-text-primary);
}
.feature-row__text {
  font-size: 0.95rem;
  line-height: 1.55;
  color: var(--color-text-secondary);
  margin: 0;
  max-width: 60ch;
}
.feature-row__deco {
  display: inline-grid;
  place-items: center;
  width: 28px;
  height: 28px;
  border-radius: 50%;
  border: 1px solid var(--color-border);
  color: var(--color-text-muted);
  font-size: 0.85rem;
  opacity: 0;
  transform: translateX(-8px);
  transition:
    opacity 0.2s ease,
    transform 0.2s ease,
    border-color 0.2s ease,
    color 0.2s ease;
}
.feature-row:hover .feature-row__deco {
  opacity: 1;
  transform: translateX(0);
  border-color: var(--color-accent);
  color: var(--color-accent);
}
@media (max-width: 700px) {
  .feature-row {
    grid-template-columns: 40px 1fr;
    gap: 1rem;
    padding: 1.5rem 0;
  }
  .feature-row__num {
    grid-row: 1;
    grid-column: 1 / -1;
    text-align: right;
  }
  .feature-row__icon {
    grid-row: 2;
    grid-column: 1;
  }
  .feature-row__body {
    grid-row: 2;
    grid-column: 2;
  }
  .feature-row__deco {
    display: none;
  }
}

/* ============ SERVICES ============ */
.services {
  padding: 3rem 0 2.5rem;
}
.services__inner {
  max-width: 880px;
  margin: 0 auto;
}
.section-head {
  max-width: 720px;
  margin: 0 auto 2.5rem;
}
.section-head--center {
  text-align: center;
  display: flex;
  flex-direction: column;
  align-items: center;
}
.section-tag {
  font-size: 0.78rem;
  text-transform: uppercase;
  letter-spacing: 0.16em;
  color: var(--color-accent);
  margin-bottom: 1rem;
  font-weight: 600;
}
.section-title {
  font-family: var(--font-display);
  font-size: clamp(1.75rem, 4vw, 2.75rem);
  font-weight: 600;
  letter-spacing: -0.02em;
  line-height: 1.1;
  margin-bottom: 1rem;
}
.section-lead {
  color: var(--color-text-secondary);
  font-size: 1.05rem;
  line-height: 1.5;
  max-width: 60ch;
  margin: 0 auto;
}
.service-grid {
  display: flex;
  flex-direction: column;
}
.service-row {
  display: grid;
  grid-template-columns: 60px 1fr auto 32px;
  gap: 1rem;
  align-items: center;
  padding: 1.25rem 0;
  border-top: 1px solid var(--color-border);
  transition: padding 0.2s var(--ease-out);
}
.service-row:hover {
  padding-left: 0.5rem;
}
.service-row:last-child {
  border-bottom: 1px solid var(--color-border);
}
.service-row__num {
  font-family: ui-monospace, monospace;
  font-size: 0.85rem;
  color: var(--color-text-muted);
}
.service-row__name {
  display: inline-flex;
  align-items: center;
  gap: 0.65rem;
  font-size: 1.1rem;
  font-weight: 500;
  color: var(--color-text-primary);
}
.service-row__icon {
  display: inline-grid;
  place-items: center;
  flex-shrink: 0;
  width: 30px;
  height: 30px;
  border-radius: 7px;
  background: rgba(225, 29, 72, 0.14);
  color: var(--color-accent);
  border: 1px solid rgba(225, 29, 72, 0.25);
  font-size: 0.7rem;
  font-weight: 600;
  line-height: 1;
  text-transform: lowercase;
  /* Long keywords like "scissors" overflow the 30×30 chip — cap with
     an ellipsis so the chip stays square. The full keyword is still
     announced via aria-label on the parent article. */
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  max-width: 30px;
}
.service-row__meta {
  font-size: 0.95rem;
  color: var(--color-text-secondary);
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
}
.service-row__count {
  color: var(--color-text-muted);
}
.service-row__price {
  color: var(--color-text-primary);
  font-weight: 600;
}
.service-row__arrow {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
  border: 1px solid var(--color-border);
  transition: all 0.15s ease;
}
.service-row:hover .service-row__arrow {
  background: var(--color-accent);
  color: white;
  border-color: var(--color-accent);
}
.service-row--skeleton .service-row__name {
  height: 1rem;
  background: var(--color-surface-2);
  border-radius: 4px;
  width: 40%;
  color: transparent;
}
.service-row--skeleton .service-row__count {
  height: 0.8rem;
  background: var(--color-surface-2);
  width: 80px;
  border-radius: 4px;
  color: transparent;
}

.services-cta {
  margin-top: 1.5rem;
}
.all-link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.7rem 1.4rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-full);
  color: var(--color-text-primary);
  font-weight: 500;
  text-decoration: none;
  transition: all 0.15s ease;
}
.all-link:hover {
  border-color: var(--color-accent);
  color: var(--color-accent);
}

/* ============ CTA STRIP ============ */
.cta-strip {
  padding: 2rem 0 5rem;
  position: relative;
}
.cta-strip__inner {
  display: grid;
  grid-template-columns: 1fr auto;
  gap: 2rem;
  align-items: center;
  padding: 2.5rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  position: relative;
  overflow: hidden;
}
.cta-strip__inner::before {
  content: '';
  position: absolute;
  inset: 0;
  background: radial-gradient(circle at 100% 0%, rgba(225, 29, 72, 0.08), transparent 50%);
  pointer-events: none;
}
.cta-strip__text h2 {
  font-family: var(--font-display);
  font-size: clamp(1.5rem, 3vw, 2rem);
  font-weight: 600;
  letter-spacing: -0.02em;
  margin: 0 0 0.5rem;
  color: var(--color-text-primary);
}
.cta-strip__text p {
  margin: 0;
  color: var(--color-text-secondary);
  font-size: 1rem;
  position: relative;
}
.cta-strip__btn {
  display: inline-flex;
  align-items: center;
  padding: 0.85rem 1.75rem;
  background: var(--color-accent);
  color: white;
  font-weight: 600;
  border-radius: var(--radius-md);
  text-decoration: none;
  font-size: 1rem;
  position: relative;
  white-space: nowrap;
}
.cta-strip__btn:hover {
  background: var(--color-accent-hover);
}

/* ============ EMPTY STATE ============ */
.empty-state {
  padding: 6rem 0;
  text-align: center;
  color: var(--color-text-muted);
}
.empty-state h1 {
  font-family: var(--font-display);
  font-size: 1.75rem;
  margin-bottom: 0.5rem;
}

@media (max-width: 800px) {
  .hero {
    padding: 3rem 0 2rem;
  }
  .bento-card--0,
  .bento-card--1,
  .bento-card--2,
  .bento-card--3 {
    grid-column: span 12;
  }
  .cta-strip__inner {
    grid-template-columns: 1fr;
    text-align: center;
  }
  .service-row {
    grid-template-columns: 36px 1fr auto;
    gap: 0.6rem;
  }
  .service-row__arrow {
    display: none;
  }
  .stats-row__cell {
    border-left: none;
    border-top: 2px solid var(--color-accent);
    padding: 0.5rem 0;
  }
  .stats-row__cell:first-child {
    border-top: none;
  }
}

/* Extra-narrow phones (≤420px — iPhone SE 1st gen, 320px windows).
   Stacks the service-row contents vertically so the count + price
   sit below the name instead of fighting for width with the icon
   chip + name + price all on one line. */
@media (max-width: 420px) {
  .service-row {
    grid-template-columns: 36px 1fr;
    gap: 0.5rem;
    row-gap: 0.25rem;
  }
  .service-row__meta {
    grid-column: 2;
    justify-self: start;
    font-size: 0.85rem;
  }
  .hero__title {
    /* The clamp floor (3rem) is too tall for 320px viewports — the
       "Салон красоты" stretched to ~2 lines fit fine but the next
       serif pair was clipping. Slightly smaller floor + larger line
       buffer for clearance. */
    font-size: clamp(2.4rem, 8vw, 5rem);
    line-height: 1.08;
  }
  .hero__inner {
    padding-left: 0.5rem;
    padding-right: 0.5rem;
  }
  .hero__lead {
    font-size: 0.95rem;
  }
  .section-title {
    font-size: clamp(1.35rem, 5vw, 1.6rem);
  }
}
@media (max-width: 360px) {
  /* Below 360 we squeeze the section width padding to 0.5rem so the
     4-category services block doesn't wrap every word. */
  .container {
    padding-left: 0.6rem;
    padding-right: 0.6rem;
  }
}
</style>
