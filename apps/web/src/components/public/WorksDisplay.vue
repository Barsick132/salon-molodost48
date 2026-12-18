<script setup lang="ts">
import { ChevronLeft, ChevronRight, X } from '@lucide/vue';
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import type { GalleryBlock, Work } from '@molodost/shared';
import type { ServiceCategorySummary } from '@/types/services';
import { isVideo, workUrl } from '@/utils/gallery';
import WorkThumb from './WorkThumb.vue';
import { useMeasure } from '@/composables/useMeasurement';

const record = useMeasure();
const props = defineProps<{
  items: Work[];
  layout: GalleryBlock['layout'];
  showTitles: boolean;
  showDescriptions: boolean;
  categories?: ServiceCategorySummary[];
  admin?: boolean;
}>();
const title = (item: Work) => (props.showTitles && item.showTitle ? item.title : '');
const description = (item: Work) =>
  props.showDescriptions && item.showDescription ? item.description : '';
const track = ref<HTMLElement>();
const first = ref(0);
const atEnd = ref(false);
const overflow = ref(false);
function measure() {
  const box = track.value;
  if (!box) return;
  overflow.value = box.scrollWidth > box.clientWidth + 1;
  atEnd.value = box.scrollLeft + box.clientWidth >= box.scrollWidth - 2;
  const step = (box.children[1] as HTMLElement)?.offsetLeft ?? 1;
  first.value = Math.round(box.scrollLeft / Math.max(1, step));
}
function scroll(by: number) {
  const box = track.value;
  if (!box) return;
  const cell = box.children[first.value + by] as HTMLElement | undefined;
  if (cell) {
    record('carousel', 'gallery');
    box.scrollTo({
      left: cell.offsetLeft,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth',
    });
  }
}
let resize: ResizeObserver | undefined;
onMounted(() => {
  if (track.value && typeof ResizeObserver !== 'undefined') {
    resize = new ResizeObserver(measure);
    resize.observe(track.value);
  }
  measure();
});
onBeforeUnmount(() => resize?.disconnect());
watch(
  () => [props.layout, props.items.map((i) => i.id).join()],
  async () => {
    await nextTick();
    measure();
  },
);

const viewer = ref<HTMLDialogElement>();
const index = ref(-1);
const current = computed(() => props.items[index.value]);
const category = computed(() => props.categories?.find((c) => c.id === current.value?.categoryId));
const failed = ref(false);
function open(i: number) {
  index.value = i;
  failed.value = false;
  viewer.value?.showModal();
  if (current.value) record('work', 'gallery', current.value.id);
}
function step(by: number) {
  if (props.items.length < 2) return;
  index.value = (index.value + by + props.items.length) % props.items.length;
  if (current.value) record('work', 'gallery', current.value.id);
  failed.value = false;
}
function keyboard(event: KeyboardEvent) {
  if ((event.target as HTMLElement)?.tagName === 'VIDEO') return;
  if (event.key === 'ArrowLeft') step(-1);
  if (event.key === 'ArrowRight') step(1);
}
let start: Touch | undefined;
function gesture(event: TouchEvent) {
  const end = event.changedTouches[0];
  if (!end || !start || (event.target as HTMLElement).tagName === 'VIDEO') return;
  const delta = start.clientX - end.clientX;
  if (Math.abs(delta) > Math.max(50, Math.abs(start.clientY - end.clientY) * 1.5))
    step(delta > 0 ? 1 : -1);
  start = undefined;
}
</script>

<template>
  <div class="works">
    <div
      ref="track"
      :class="[
        'works-track',
        layout,
        { single: items.length === 1, pair: items.length === 2, trio: items.length === 3 },
      ]"
      @scroll.passive="measure"
      @keydown.left.prevent="layout === 'carousel' && scroll(-1)"
      @keydown.right.prevent="layout === 'carousel' && scroll(1)"
    >
      <button
        v-for="(item, i) in items"
        :key="item.id"
        class="work"
        type="button"
        :aria-label="
          (isVideo(item) ? 'Открыть видео ' : 'Открыть фото ') + (title(item) || item.alt || i + 1)
        "
        @click="open(i)"
      >
        <WorkThumb :item="item" :admin="admin" :alt="item.alt || title(item)" />
        <span v-if="title(item) || description(item)" class="caption">
          <strong v-if="title(item)">{{ title(item) }}</strong>
          <span v-if="description(item)">{{ description(item) }}</span>
        </span>
      </button>
    </div>
    <div v-if="layout === 'carousel' && overflow" class="rail">
      <div class="progress">
        <span :style="{ width: (atEnd ? 1 : (first + 1) / items.length) * 100 + '%' }"></span>
      </div>
      <button type="button" :disabled="!first" @click="scroll(-1)" aria-label="Прокрутить назад">
        <ChevronLeft :size="20" aria-hidden="true" />
      </button>
      <button type="button" :disabled="atEnd" @click="scroll(1)" aria-label="Прокрутить вперёд">
        <ChevronRight :size="20" aria-hidden="true" />
      </button>
    </div>
    <dialog
      ref="viewer"
      aria-label="Просмотр работы"
      @close="index = -1"
      @keydown="keyboard"
      @click.self="viewer?.close()"
    >
      <div v-if="current" class="stage">
        <div class="controls">
          <span aria-live="polite">{{ index + 1 }} / {{ items.length }}</span>
          <button type="button" aria-label="Закрыть" autofocus @click="viewer?.close()">
            <X :size="20" aria-hidden="true" />
          </button>
        </div>
        <div
          class="media"
          @touchstart.passive="start = $event.touches.length === 1 ? $event.touches[0] : undefined"
          @touchend.passive="gesture"
          @touchcancel="start = undefined"
        >
          <p v-if="failed" role="alert">Не удалось открыть файл.</p>
          <video
            v-else-if="isVideo(current)"
            :key="current.id"
            :src="workUrl(current, admin)"
            controls
            playsinline
            preload="metadata"
            :poster="current.thumbnail ? workUrl(current, admin, true) : undefined"
            @error="failed = true"
          ></video>
          <img
            v-else
            :key="current.id"
            :src="workUrl(current, admin)"
            :alt="current.alt || title(current)"
            @error="failed = true"
          />
        </div>
        <div class="meta">
          <div class="copy">
            <h3 v-if="title(current)">{{ title(current) }}</h3>
            <p v-if="description(current)">{{ description(current) }}</p>
            <RouterLink
              v-if="category"
              :to="{ path: '/services', hash: '#cat-' + category.slug }"
              @click.capture="record('category', 'gallery', category.id)"
              @click="viewer?.close()"
              >Цены · {{ category.name }}</RouterLink
            >
          </div>
          <div v-if="items.length > 1" class="step">
            <button type="button" aria-label="Предыдущая работа" @click="step(-1)">
              <ChevronLeft :size="20" aria-hidden="true" />
            </button>
            <button type="button" aria-label="Следующая работа" @click="step(1)">
              <ChevronRight :size="20" aria-hidden="true" />
            </button>
          </div>
        </div>
      </div>
    </dialog>
  </div>
</template>
<style scoped>
.works {
  --gap: clamp(0.6rem, 1.4vw, 1.65rem);
  min-width: 0;
  overflow-wrap: anywhere;
  container-type: inline-size;
}
.works-track {
  display: grid;
  position: relative;
  gap: var(--gap);
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.work {
  display: flex;
  flex-direction: column;
  text-align: left;
  min-width: 0;
  position: relative;
  justify-content: flex-start;
}
.work:focus-visible {
  outline-offset: -4px;
  outline-color: white;
  z-index: 1;
}
.work .work-thumb {
  height: auto;
  aspect-ratio: 4/5;
  flex: none;
}
.work:is(:hover, :focus-visible) :deep(img) {
  transform: scale(1.045);
}
.caption {
  display: grid;
  gap: 0.35rem;
  margin-top: 1rem;
  line-height: 1.35;
}
.caption strong {
  font-size: clamp(1.1rem, 1.6vw, 1.65rem);
  letter-spacing: -0.03em;
}
.caption span,
.caption strong {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.caption span {
  font-size: 1rem;
  white-space: pre-line;
}
.mosaic {
  grid-template-columns: repeat(4, minmax(0, 1fr));
  grid-auto-rows: 24cqw;
}
.mosaic .work:first-child {
  grid-column: span 2;
  grid-row: span 2;
}
.mosaic .work-thumb {
  height: 100%;
  aspect-ratio: auto;
}
.mosaic .caption {
  position: absolute;
  bottom: 0;
  left: 0;
  right: 0;
  color: white;
  padding: clamp(1rem, 1.65vw, 2rem);
  padding-top: 4rem;
  background: linear-gradient(transparent, #000b 50%, #000c);
  margin: 0;
  max-height: 100%;
  overflow: hidden;
}
.mosaic .work:first-child strong {
  font-size: clamp(1.4rem, 2.8vw, 3rem);
}
.mosaic.trio {
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.mosaic.pair {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  grid-auto-rows: 48cqw;
}
.mosaic.pair .work:first-child,
.mosaic.single .work:first-child {
  grid-column: auto;
  grid-row: auto;
}
.mosaic.single {
  grid-auto-rows: clamp(20rem, 50cqw, 42rem);
}
.works-track.single {
  grid-template-columns: 1fr;
}
.works-track.pair:not(.carousel) {
  grid-template-columns: repeat(2, minmax(0, 1fr));
}
.single:not(.mosaic) .work-thumb {
  aspect-ratio: 16/9;
  max-height: 70vh;
}
.carousel {
  display: flex;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  overscroll-behavior-x: contain;
  scrollbar-width: none;
}
.carousel .work {
  scroll-snap-align: start;
  flex: 0 0 calc((100% - 2 * var(--gap)) / 3);
}
.carousel.pair .work {
  flex-basis: calc((100% - var(--gap)) / 2);
}
.carousel.single .work {
  flex-basis: 100%;
}
.rail,
.step,
.controls,
.meta {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}
.rail {
  margin-top: 1.3rem;
}
.progress {
  height: 2px;
  flex: 1;
  background: var(--color-border);
  margin-right: 1rem;
}
.progress span {
  display: block;
  height: 100%;
  background: var(--color-text-primary);
  transition: width 0.25s;
}
.rail button,
dialog button {
  width: 46px;
  height: 46px;
  display: grid;
  place-items: center;
  border: 1px solid;
  border-radius: 50%;
}
.rail button:disabled {
  opacity: 0.3;
}
.rail button:enabled:hover {
  color: var(--color-bg);
  background: var(--color-text-primary);
}
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  background: transparent;
  color: white;
  border: 0;
  width: min(94vw, 80rem);
  max-height: 100dvh;
  max-width: none;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: rgb(12 11 11 / 96%);
}
:global(body:has(dialog[open])) {
  overflow: hidden;
}
.stage {
  display: grid;
  gap: 0.85rem;
  padding: 1rem 0;
  grid-template-columns: minmax(0, 1fr);
}
.controls,
.meta {
  justify-content: space-between;
  padding-inline: 0.25rem;
}
dialog button {
  border-color: #fff8;
}
dialog button:hover {
  background: #fff2;
}
dialog :focus-visible {
  outline-color: white;
  outline-offset: 1px;
}
.media {
  height: 65dvh;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  place-items: center;
  touch-action: pan-y pinch-zoom;
}
.media :is(img, video) {
  width: 100%;
  height: 100%;
  max-width: 100%;
  min-width: 0;
  max-height: 65dvh;
  object-fit: contain;
}
.meta {
  align-items: flex-start;
}
.copy {
  display: grid;
  gap: 0.5rem;
  max-width: 48rem;
  min-width: 0;
}
.copy h3 {
  font-size: clamp(1.25rem, 2vw, 1.75rem);
}
.copy p {
  white-space: pre-line;
}
.copy a {
  color: white;
  text-decoration: underline;
  text-underline-offset: 0.25rem;
  font-weight: 650;
}
@container (min-width:721px) {
  .mosaic:not(.trio, .pair, .single) .work:nth-last-child(1):nth-child(4n + 4) {
    grid-column: span 2;
  }
  .mosaic:not(.trio, .pair, .single) .work:nth-last-child(2):nth-child(4n + 2),
  .mosaic:not(.trio, .pair, .single) .work:nth-last-child(1):nth-child(4n + 3) {
    grid-column: span 2;
  }
  .mosaic:not(.trio, .pair, .single) .work:last-child:nth-child(4n + 2) {
    grid-column: 1/-1;
  }
}
@container (max-width:720px) {
  .works-track:not(.single) {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .mosaic:not(.single) {
    grid-auto-rows: 55cqw;
  }
  .mosaic:not(.pair, .single) .work:first-child {
    grid-row: span 1;
    grid-column: span 2;
  }
  .mosaic:not(.pair, .single) .work:last-child:nth-child(even) {
    grid-column: span 2;
  }
  .mosaic .caption {
    padding: 2.5rem 0.65rem 0.65rem;
    gap: 0.2rem;
  }
  .caption strong {
    font-size: 1rem;
  }
  .caption span {
    font-size: 0.9rem;
  }
  .carousel:not(.single) .work {
    flex-basis: 77%;
  }
  .step {
    gap: 0.4rem;
  }
}
</style>
