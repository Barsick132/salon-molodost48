<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { HeroPayload } from '@/stores/blocks';
import { useSiteStore } from '@/stores/site';
import BookingLink from './BookingLink.vue';

const props = defineProps<{ cover: HeroPayload; first: boolean; more: boolean }>();
const site = useSiteStore();
const title = computed(() => {
  const { titleBefore, titleAccent, title } = props.cover;
  return [titleBefore, titleAccent].filter(Boolean).join(' ') || title || site.settings.brand.name;
});
const secondary = computed(() => {
  const target = props.cover.secondaryCtaHref;
  const href = target === '#' ? site.settings.cta.url : target;
  if (!href || href === '#') return;
  if (!site.settings.gallery && /^\/gallery(?:[/?#]|$)/.test(href)) return;
  if (!site.settings.pages.servicesEnabled && /^\/services(?:[/?#]|$)/.test(href)) return;
  return href;
});

const photos = computed(() =>
  props.cover.imageUrl
    ? Array.from(new Set([props.cover.imageUrl, ...(props.cover.slides ?? [])]))
    : [],
);
const index = ref(0);
const direction = ref(1);
const active = computed(() => photos.value[index.value]);
const failed = ref<string[]>([]);
const available = computed(() => photos.value.filter((src) => !failed.value.includes(src)));
watch(photos, () => {
  index.value = 0;
  failed.value = [];
});

function turn(step: number) {
  const frames = available.value;
  if (frames.length < 2) return;
  direction.value = step;
  const current = frames.indexOf(active.value ?? '');
  index.value = photos.value.indexOf(frames[(current + step + frames.length) % frames.length]!);
}
function skipBroken(event: Event) {
  const src = (event.target as HTMLImageElement).getAttribute('src');
  if (!src || failed.value.includes(src)) return;
  failed.value.push(src);
  if (src === active.value) index.value = photos.value.indexOf(available.value[0] ?? '');
}

let start: Touch | undefined;
function swipe(event: TouchEvent) {
  const touch = event.changedTouches[0];
  if (!start || !touch) return;
  const dx = start.clientX - touch.clientX;
  if (Math.abs(dx) > Math.max(55, 1.8 * Math.abs(start.clientY - touch.clientY)))
    turn(dx > 0 ? 1 : -1);
  start = undefined;
}

function scrollNext(event: MouseEvent) {
  const section = (event.currentTarget as HTMLElement).closest('section')?.nextElementSibling;
  section?.scrollIntoView({
    behavior:
      props.cover.motion === false || matchMedia('(prefers-reduced-motion: reduce)').matches
        ? 'instant'
        : 'smooth',
  });
}
</script>

<template>
  <div
    class="cover"
    :class="{ 'has-photo': active }"
    @touchstart.passive="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
    @touchend.passive="swipe"
    @touchcancel="start = undefined"
  >
    <div v-if="active" class="hero__bg">
      <Transition :name="direction > 0 ? 'forward' : 'back'">
        <img
          :key="active"
          :src="active"
          alt=""
          :fetchpriority="first ? 'high' : 'auto'"
          :class="{ campaign: active.startsWith('/images/') }"
          @error="skipBroken"
        />
      </Transition>
      <div v-if="cover.showOverlay" class="hero__bg-overlay"></div>
    </div>
    <div class="container hero__inner">
      <div class="hero__copy">
        <p v-if="cover.eyebrow" class="hero__eyebrow">{{ cover.eyebrow }}</p>
        <component
          :is="first ? 'h1' : 'h2'"
          class="hero__title"
          :class="{ long: title.length > 10, extra: title.length > 25 }"
        >
          <template v-if="cover.titleBefore || cover.titleAccent"
            >{{ cover.titleBefore }}
            <span v-if="cover.titleAccent" class="title-accent">{{ cover.titleAccent }}</span>
          </template>
          <template v-else>{{ title }}</template>
          <svg
            class="ink"
            viewBox="0 0 350 48"
            preserveAspectRatio="none"
            fill="none"
            aria-hidden="true"
          >
            <path
              pathLength="1"
              d="M4 32Q145 3 324 9 Q345 10 318 13 Q197 28 132 40 Q124 42 150 38 Q270 21 346 25"
              stroke="currentColor"
              stroke-linecap="round"
              stroke-linejoin="round"
              stroke-width="5"
            />
          </svg>
        </component>
        <p v-if="cover.lead" class="hero__lead">{{ cover.lead }}</p>
        <div class="hero__cta">
          <BookingLink v-if="site.settings.cta.showInHero" class="hero__cta-primary" />
          <a
            v-if="cover.secondaryCtaLabel && secondary"
            :href="secondary"
            class="hero__cta-secondary"
            >{{ cover.secondaryCtaLabel }}</a
          >
        </div>
      </div>
    </div>
    <div class="container cover-base">
      <RouterLink v-if="site.settings.contact.address" to="/contacts" class="hero__meta">
        <svg
          width="19"
          height="19"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="1.65"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 0 1 16 0Z" />
          <circle cx="12" cy="10" r="2.9" />
        </svg>
        {{ site.settings.contact.address }}
      </RouterLink>
      <button
        v-if="cover.showScrollCue && more"
        type="button"
        class="hero__scroll-cue"
        aria-label="Прокрутить вниз"
        @click="scrollNext"
      >
        <svg
          viewBox="0 0 24 24"
          width="22"
          height="22"
          fill="none"
          stroke="currentColor"
          stroke-width="1.6"
          aria-hidden="true"
        >
          <path d="m5 9 7 7 7-7" />
        </svg>
      </button>
      <div
        v-if="active && available.length > 1"
        class="gallery"
        role="group"
        aria-label="Фотографии обложки"
        @keydown.left.prevent="turn(-1)"
        @keydown.right.prevent="turn(1)"
      >
        <span class="counter" aria-live="polite" aria-atomic="true">
          <span class="sr">Фото </span>0{{ available.indexOf(active) + 1 }}
          <span class="track" aria-hidden="true"
            ><i
              :style="{
                transform: 'scaleX(' + (available.indexOf(active) + 1) / available.length + ')',
              }"
            ></i
          ></span>
          <span class="sr"> из </span><span>0{{ available.length }}</span>
        </span>
        <button type="button" aria-label="Предыдущее фото" @click="turn(-1)">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            aria-hidden="true"
          >
            <path d="m15 5-7 7 7 7" />
          </svg>
        </button>
        <button type="button" aria-label="Следующее фото" @click="turn(1)">
          <svg
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            aria-hidden="true"
          >
            <path d="m9 5 7 7-7 7" />
          </svg>
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.cover {
  position: relative;
  isolation: isolate;
  overflow: clip;
  display: flex;
  flex-direction: column;
  min-height: clamp(34rem, 46vw, 53rem);
  color: var(--color-text-primary);
  background: var(--color-surface-1);
}
.has-photo {
  background: #161616;
  color: #faf9f6;
}
.hero__bg,
.hero__bg img,
.hero__bg::after,
.hero__bg-overlay {
  position: absolute;
  inset: 0;
}
.hero__bg {
  z-index: -1;
  overflow: hidden;
}
.hero__bg img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.hero__bg img.campaign {
  object-position: 65% 35%;
}
.hero__bg::after {
  content: '';
  z-index: 2;
  background:
    linear-gradient(90deg, #0b0b0bc4 0%, #0b0b0b70 40%, transparent 70%),
    linear-gradient(0deg, #080808a6, transparent 26%);
}
.hero__bg-overlay {
  z-index: 1;
  background: #09090960;
}
.hero--h-right .hero__bg::after {
  transform: scaleX(-1);
}
.hero--h-center .hero__bg::after {
  background: #09090978;
}
.hero__inner {
  flex: 1;
  display: flex;
  align-items: center;
  padding-block: clamp(4rem, 6.1vw, 8rem) clamp(2.75rem, 4vw, 5rem);
}
.hero__copy {
  container-type: inline-size;
  width: 59%;
}
.hero--top .hero__inner {
  align-items: flex-start;
}
.hero--bottom .hero__inner {
  align-items: flex-end;
}
.hero--h-right .hero__inner,
.hero--h-right .hero__cta {
  justify-content: flex-end;
  text-align: right;
}
.hero--h-right .hero__lead,
.hero--h-right .hero__title {
  margin-left: auto;
}
.hero--h-center .hero__inner,
.hero--h-center .hero__cta {
  justify-content: center;
  text-align: center;
}
.hero--h-center .hero__lead,
.hero--h-center .hero__title {
  margin-inline: auto;
}
.hero--h-center .hero__copy {
  width: 80%;
}
.hero__eyebrow {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  font-size: clamp(0.88rem, 1.12vw, 1.15rem);
  font-weight: 600;
  letter-spacing: 0.035em;
  margin-bottom: clamp(0.9rem, 1.45vw, 1.6rem);
}
.hero__eyebrow::before {
  content: '';
  display: block;
  width: 2.4rem;
  height: 2px;
  flex-shrink: 0;
  background: var(--accent);
}
.hero--h-center .hero__eyebrow {
  justify-content: center;
}
.hero--h-right .hero__eyebrow {
  justify-content: flex-end;
}
.hero__title {
  position: relative;
  font: 550 min(9.8vw, 10.5rem)/1.06 var(--display);
  font-size: min(19.4cqi, 10.5rem);
  letter-spacing: -0.052em;
  margin: 0 0 0.36em -0.045em;
  text-transform: uppercase;
  width: fit-content;
  max-width: 100%;
  text-wrap: balance;
}
.hero__title.long {
  font-size: clamp(3rem, 6.7vw, 7rem);
  margin-bottom: 0.54em;
}
.hero__title.extra {
  font-size: clamp(2.3rem, 4.6vw, 5rem);
}
.title-accent {
  color: var(--color-link);
}
.has-photo .title-accent {
  color: color-mix(in srgb, var(--accent), white 35%);
}
.ink {
  position: absolute;
  right: -2%;
  bottom: -0.23em;
  width: 53%;
  height: 0.32em;
  color: var(--accent);
  overflow: visible;
  pointer-events: none;
}
.hero__lead {
  font: 480 clamp(1.06rem, 1.38vw, 1.4rem)/1.48 var(--font-base);
  max-width: 24em;
  text-wrap: balance;
  white-space: pre-line;
}
.hero__cta {
  display: flex;
  gap: 1.6rem;
  align-items: center;
  flex-wrap: wrap;
}
.hero__cta:not(:empty) {
  margin-top: clamp(1.6rem, 2.45vw, 3rem);
}
.hero__cta-primary {
  min-height: 3.65rem;
  padding-inline: 2rem;
}
.hero__cta-secondary {
  display: inline-flex;
  align-items: center;
  font-weight: 650;
  padding: 0.75rem 0.1rem;
  text-decoration: underline;
  text-underline-offset: 0.4rem;
  text-decoration-thickness: 1px;
  text-decoration-color: currentColor;
}
.hero__cta-secondary:hover,
.hero__meta:hover {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--accent);
  text-decoration-thickness: 2px;
  text-underline-offset: 0.38rem;
}
.cover-base,
.hero__meta,
.gallery,
.counter {
  display: flex;
  align-items: center;
}
.cover-base {
  gap: 1rem;
  min-height: 4.5rem;
  padding-bottom: clamp(1.2rem, 2vw, 2.3rem);
}
.hero__meta {
  font-size: 0.96rem;
  font-weight: 550;
  gap: 0.5rem;
  min-height: 44px;
}
.hero__meta svg {
  flex-shrink: 0;
}
.gallery {
  gap: 0.6rem;
  margin-left: auto;
}
.gallery button,
.hero__scroll-cue {
  width: 3rem;
  height: 3rem;
  display: grid;
  place-items: center;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, currentColor 70%, transparent);
  transition:
    color 0.22s,
    background 0.22s;
}
.has-photo button {
  background: #0a0a0a44;
}
.cover button:hover {
  background: var(--accent);
  color: var(--on-accent);
  border-color: transparent;
}
.hero__scroll-cue {
  margin-inline: auto;
}
.counter {
  gap: 0.9rem;
  font-weight: 650;
  font-size: 0.92rem;
  letter-spacing: 0.02em;
  font-variant-numeric: tabular-nums;
  margin-right: 0.9rem;
}
.sr {
  position: absolute;
  width: 1px;
  height: 1px;
  clip-path: inset(50%);
  overflow: hidden;
}
.track {
  width: clamp(4.5rem, 8vw, 9rem);
  height: 2px;
  background: #fff6;
}
.track i {
  display: block;
  height: 100%;
  width: 100%;
  background: var(--accent);
  transform-origin: left;
  transition: transform 0.55s var(--ease-out);
}
.has-photo :focus-visible {
  outline-color: white;
}
@media (max-width: 1024px) {
  .hero__bg img.campaign {
    object-position: 61% 50%;
  }
  .hero__lead {
    max-width: 21em;
  }
}
@media (max-width: 760px) {
  .cover {
    min-height: 0;
  }
  .cover.has-photo {
    min-height: clamp(37rem, 142vw, 49rem);
  }
  .hero__bg {
    bottom: auto;
    height: clamp(22rem, 100vw, 34rem);
  }
  .hero__bg img.campaign {
    object-position: 84% center;
  }
  .hero__bg::after,
  .hero--h-center .hero__bg::after {
    background: linear-gradient(0deg, #161616, #161616ba 18%, transparent 55%);
  }
  .hero__inner {
    padding-top: 3rem;
    padding-bottom: 1.6rem;
  }
  .has-photo .hero__inner {
    padding-top: clamp(15rem, 63vw, 23rem);
  }
  .hero__copy,
  .hero--h-center .hero__copy {
    width: 100%;
  }
  .hero__title {
    font-size: 16vw;
    font-size: 19.4cqi;
    margin-bottom: 0.44em;
  }
  .hero__title.long {
    font-size: 12vw;
  }
  .hero__title.extra {
    font-size: 9vw;
  }
  .hero__lead {
    max-width: 28em;
    font-size: 1rem;
    text-wrap: pretty;
  }
  .hero__eyebrow {
    font-size: 0.91rem;
    margin-bottom: 0.55rem;
    text-shadow: 0 1px 7px #16161688;
  }
  .hero__eyebrow::before {
    width: 1.6rem;
  }
  .hero__cta {
    gap: 1.1rem;
  }
  .hero__cta:not(:empty) {
    margin-top: 1.35rem;
  }
  .hero__cta-primary {
    font-size: 0.96rem;
    min-height: 3.2rem;
    padding: 0.8rem 1.25rem;
  }
  .hero__cta-secondary {
    font-size: 0.94rem;
  }
  .cover-base {
    gap: 0.5rem;
    min-height: 0;
    padding-bottom: 1.1rem;
    flex-wrap: wrap;
  }
  .hero__meta {
    font-size: 0.86rem;
  }
  .gallery {
    gap: 0.35rem;
  }
  .gallery button,
  .hero__scroll-cue {
    width: 44px;
    height: 44px;
  }
  .counter {
    position: absolute;
    left: var(--gutter);
    top: 1.3rem;
    gap: 0.5rem;
    padding: 0.35rem 0.7rem;
    border-radius: 2rem;
    font-size: 0.8rem;
    background: #101010a8;
  }
  .track {
    width: 2.5rem;
  }
}
@media (max-width: 395px) {
  .hero__cta {
    gap: 0.85rem;
  }
  .hero__cta-primary {
    font-size: 0.9rem;
    padding-inline: 1rem;
    gap: 0.45rem;
  }
  .hero__cta-secondary {
    font-size: 0.87rem;
  }
  .hero__meta {
    font-size: 0.8rem;
  }
}
@media (max-width: 354px) {
  .hero__cta {
    gap: 0.5rem;
  }
  .hero__cta-secondary {
    font-size: 0.81rem;
  }
  .hero__cta-primary :deep(svg) {
    display: none;
  }
  .hero__cta-primary {
    padding-inline: 0.85rem;
    font-size: 0.86rem;
  }
  .hero__meta {
    font-size: 0.75rem;
    gap: 0.2rem;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .in-view[data-motion='on'] .hero__title {
    animation: headline 0.78s cubic-bezier(0.17, 0.83, 0.21, 1) both;
  }
  .in-view[data-motion='on'] .ink path {
    stroke-dasharray: 1;
    animation: draw 0.75s 0.45s ease-out both;
  }
  .in-view[data-motion='on'] .hero__lead,
  .in-view[data-motion='on'] .hero__cta {
    animation: appear 0.65s 0.24s var(--ease-out) both;
  }
  .in-view[data-motion='on'] .hero__bg {
    animation: focus 1.55s var(--ease-out) both;
  }
  .forward-enter-active,
  .back-enter-active {
    z-index: 1;
    animation: wipe 0.7s cubic-bezier(0.65, 0, 0.18, 1) both;
  }
  .back-enter-active {
    animation-name: wipe-back;
  }
  .forward-leave-active,
  .back-leave-active {
    transition: opacity 0.7s;
  }
  .forward-leave-to,
  .back-leave-to {
    opacity: 0.75;
  }
}
@keyframes draw {
  from {
    stroke-dashoffset: 1;
  }
  to {
    stroke-dashoffset: 0;
  }
}
@keyframes headline {
  from {
    clip-path: inset(0 0 120% 0);
    transform: translateY(0.25em);
  }
  to {
    clip-path: inset(-20% -10% -40% -10%);
    transform: none;
  }
}
@keyframes focus {
  from {
    transform: scale(1.048);
  }
  to {
    transform: scale(1);
  }
}
@keyframes appear {
  from {
    opacity: 0;
    transform: translateY(1rem);
  }
  to {
    opacity: 1;
    transform: none;
  }
}
@keyframes wipe {
  from {
    clip-path: inset(0 0 0 100%);
    transform: scale(1.045);
  }
  to {
    clip-path: inset(0);
    transform: none;
  }
}
@keyframes wipe-back {
  from {
    clip-path: inset(0 100% 0 0);
    transform: scale(1.045);
  }
  to {
    clip-path: inset(0);
    transform: none;
  }
}
</style>
