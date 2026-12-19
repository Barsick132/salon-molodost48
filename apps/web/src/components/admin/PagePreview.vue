<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { Monitor, Smartphone } from '@lucide/vue';
import { promotionStatus, type Gallery, type Products, type Promotions } from '@molodost/shared';
import type { BlockBase } from '@/stores/blocks';
import { chooseWorks } from '@/utils/gallery';
import { selectedPromotions } from '@/utils/promotions';
import { selectedProducts } from '@/utils/products';
import { useTheme } from '@/utils/theme';
import { useSiteStore } from '@/stores/site';
import { paletteStyles } from '@/utils/accent';
import HomePage from '@/pages/public/HomePage.vue';
import SiteHeader from '@/components/public/SiteHeader.vue';
import SiteFooter from '@/components/public/SiteFooter.vue';

const props = defineProps<{
  blocks: BlockBase[];
  gallery: Gallery;
  promotions: Promotions;
  products: Products;
  focusId?: string;
  interactive?: boolean;
}>();
const emit = defineEmits<{ edit: [id: string] }>();
const device = ref<'phone' | 'desktop'>('phone');
const frame = ref<HTMLIFrameElement>();
const host = ref<HTMLElement>();
const target = shallowRef<HTMLElement>();
const { preference } = useTheme();
const site = useSiteStore();
const width = ref(390);
const viewport = computed(() => (device.value === 'phone' ? 390 : 1280));
const zoom = computed(() => Math.min(1, width.value / viewport.value));
const focused = computed(() => props.blocks.find((b) => b.id === props.focusId));
const selectionNote = computed(() => {
  if (!props.interactive) return '';
  if (focused.value?.type === 'products')
    return selectedProducts(props.products.items, focused.value.payload.selection).length
      ? ''
      : 'Выберите товары для показа. Пустая подборка на сайте скрыта.';
  if (focused.value?.type !== 'promotions') return '';
  const items = selectedPromotions(
    props.promotions.items,
    focused.value.payload.selection,
    'editor',
  );
  if (!items.length) return 'Пока нет акций для показа. Пустой блок на сайте скрыт.';
  if (items.some((item) => promotionStatus(item) === 'scheduled'))
    return 'Здесь видны и запланированные акции. Гости увидят их с даты начала.';
  return '';
});
const noWorks = computed(
  () =>
    props.interactive &&
    focused.value?.type === 'gallery' &&
    !chooseWorks(props.gallery.items, focused.value.payload).length,
);
const sample = computed(
  () =>
    noWorks.value &&
    !props.gallery.items.some((i) => !i.archived) &&
    focused.value?.type === 'gallery' &&
    focused.value.payload.source === 'latest' &&
    focused.value.payload.kind !== 'video',
);
const previewGallery = computed<Gallery>(() => {
  if (!sample.value) return props.gallery;
  return {
    options: props.gallery.options,
    items: ['copper', 'nails', 'eyes', 'women', 'manicure', 'men'].map((name, i) => ({
      id: 'example-' + name,
      mime: 'image/webp',
      size: 0,
      thumbnail: false,
      archived: false,
      createdAt: '',
      publishedAt: null,
      title: [
        'Окрашивание',
        'Маникюр',
        'Брови и ресницы',
        'Стрижка',
        'Уход за руками',
        'Мужская стрижка',
      ][i]!,
      alt: '',
      description: 'Пример описания',
      categoryId: '',
      showTitle: true,
      showDescription: true,
    })),
  };
});
let resize: ResizeObserver | undefined;
let sections: MutationObserver | undefined;
function scrollToFocus() {
  const doc = target.value?.ownerDocument;
  if (
    !doc ||
    !props.focusId ||
    (!props.interactive && focused.value?.type === 'gallery' && !props.gallery.options.enabled)
  )
    return;
  const block = Array.from(doc.querySelectorAll<HTMLElement>('[data-block]')).find(
    (el) => el.dataset.block === props.focusId,
  );
  if (!block) return;
  const top =
    block.getBoundingClientRect().top +
    (doc.defaultView?.scrollY || 0) -
    (doc.querySelector('header')?.offsetHeight || 0);
  doc.defaultView?.scrollTo(0, Math.max(0, top));
}
function jump() {
  nextTick(() => requestAnimationFrame(scrollToFocus));
}
watch([() => props.focusId, device, noWorks, selectionNote], jump);
watch(preference, (mode) => {
  if (target.value) target.value.ownerDocument.documentElement.dataset.theme = mode;
});
watch(
  () => site.settings.palettes,
  (palettes) => {
    const sheet = target.value?.ownerDocument.getElementById('site-palettes');
    if (sheet) sheet.textContent = paletteStyles({ palettes });
  },
);
function setup() {
  const doc = frame.value?.contentDocument;
  if (!doc || !host.value || !doc.body) return;
  doc.documentElement.lang = 'ru';
  doc.documentElement.dataset.theme = preference.value;
  // Same Vue components and production styles at the selected viewport. No site scripts
  // run in the iframe, and no draft data is written to the URL or local storage.
  for (const style of document.head.querySelectorAll('style,link[rel="stylesheet"]')) {
    const clone = style.cloneNode(true);
    clone.addEventListener('load', jump);
    doc.head.appendChild(clone);
  }
  const css = doc.createElement('style');
  css.textContent =
    'html{scrollbar-width:thin}body{display:block;height:auto}#app{min-height:100vh}' +
    (!props.interactive
      ? '[data-block]:hover{cursor:pointer;outline:3px solid var(--accent);outline-offset:-3px}'
      : '');
  doc.head.appendChild(css);
  doc.addEventListener(
    'click',
    (event) => {
      const node = event.target as HTMLElement;
      const id = node.closest<HTMLElement>('[data-block]')?.dataset.block;
      if (!props.interactive || node.closest('a,header,footer')) {
        event.preventDefault();
        event.stopPropagation();
        if (id && !props.interactive) emit('edit', id);
      }
    },
    true,
  );
  doc.addEventListener('auxclick', (e) => e.preventDefault(), true);
  resize?.disconnect();
  resize = new ResizeObserver(([r]) => {
    if (r?.contentRect.width) {
      width.value = r.contentRect.width;
      jump();
    }
  });
  resize.observe(host.value);
  target.value = doc.getElementById('app')!;
  sections?.disconnect();
  sections = new MutationObserver((mutations) => {
    if (mutations.some((m) => Array.from(m.addedNodes).some((n) => n.nodeName === 'SECTION')))
      jump();
  });
  sections.observe(target.value, { childList: true, subtree: true });
  nextTick(() => doc.fonts.ready.then(jump));
  jump();
}
onBeforeUnmount(() => {
  resize?.disconnect();
  sections?.disconnect();
});
</script>
<template>
  <aside class="page-preview">
    <div class="device-bar">
      <strong>Предпросмотр</strong>
      <div>
        <button
          v-for="(label, key) in { phone: 'Телефон', desktop: 'Компьютер' }"
          :key="key"
          type="button"
          :aria-label="label"
          :title="label"
          :aria-pressed="device === key"
          @click="device = key"
        >
          <component :is="key === 'phone' ? Smartphone : Monitor" :size="20" aria-hidden="true" />
        </button>
      </div>
    </div>
    <p v-if="sample" role="note">
      Пример на иллюстрациях. На сайте появятся только работы вне архива.
    </p>
    <p v-else-if="noWorks" role="note">
      В подборке пока нет доступных работ. Пустой блок на сайте скрыт.
    </p>
    <p v-else-if="selectionNote" role="note">{{ selectionNote }}</p>
    <p v-else-if="!interactive">Нажмите на блок в макете, чтобы его изменить.</p>
    <div class="paper" ref="host">
      <iframe
        ref="frame"
        title="Предпросмотр главной"
        srcdoc="<!doctype html><html><head></head><body><div id='app'></div></body></html>"
        :style="{
          width: viewport + 'px',
          height: 100 / zoom + '%',
          transform: 'scale(' + zoom + ')',
        }"
        @load="setup"
      ></iframe>
    </div>
    <Teleport v-if="target" :to="target">
      <SiteHeader />
      <main>
        <HomePage
          :preview="blocks"
          :gallery="previewGallery"
          :promotions="promotions"
          :products="products"
          :focus-id="interactive ? focusId : undefined"
        />
      </main>
      <SiteFooter />
    </Teleport>
  </aside>
</template>
<style scoped>
.page-preview {
  background: var(--color-surface-3);
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
  border-radius: 1rem;
  min-width: 0;
  padding: 0.8rem 1rem 1rem;
  min-height: 0;
}
.device-bar,
.device-bar > div {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  justify-content: space-between;
}
.device-bar strong {
  font-size: 1rem;
}
.device-bar button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 0.6rem;
  color: var(--color-text-secondary);
}
.device-bar [aria-pressed='true'] {
  background: var(--color-surface-1);
  box-shadow: var(--shadow-sm);
  color: var(--color-link);
}
p {
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.paper {
  position: relative;
  flex: 1;
  overflow: hidden;
  border-radius: 0.55rem;
  min-height: 0;
}
iframe {
  display: block;
  border: none;
  position: absolute;
  inset: 0;
  transform-origin: top left;
  background: var(--color-surface-1);
}
@supports (translate: -50% 0) {
  iframe {
    left: 50%;
    translate: -50% 0;
    transform-origin: top center;
  }
}
</style>
