<script setup lang="ts">
import ContentIconField from '@/components/admin/ContentIconField.vue';
import SwitchTrack from '@/components/ui/SwitchTrack.vue';
import { shallowRef, ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Eye,
  Pencil,
  Plus,
  Trash2,
  X,
} from '@lucide/vue';
import {
  GalleryBlock,
  HeroBlock,
  heroTitle,
  MAX_HERO_PHOTOS,
  PromotionBlock,
  PromotionOptions,
  type Promotions,
  ProductBlock,
  ProductOptions,
  type Products,
  type Gallery,
  type BlockPayloadByType,
} from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useDialog } from '@/composables/useDialog';
import { useAuthStore } from '@/stores/auth';
import { useSiteStore } from '@/stores/site';
import {
  useBlocksStore,
  type BlockBase,
  type BlockType,
  type StatItem,
  type AdvantageItem,
  type CtaStripPayload,
} from '@/stores/blocks';
import { Field, ImageUploader, NativeSelect } from '@/components/ui';
import { orderedIdsAfterMove } from '@/utils/reorder';
import { useRowDrag } from '@/composables/useRowDrag';
import OrderControls from '@/components/admin/OrderControls.vue';
import { useRoute, useRouter } from 'vue-router';
import { useMediaQuery } from '@vueuse/core';
import { emptyGallery, chooseWorks } from '@/utils/gallery';
import { selectedPromotions } from '@/utils/promotions';
import { selectedProducts } from '@/utils/products';
import PagePreview from '@/components/admin/PagePreview.vue';
import GalleryFields from '@/components/admin/GalleryFields.vue';
import PromotionFields from '@/components/admin/PromotionFields.vue';
import ProductFields from '@/components/admin/ProductFields.vue';
import BlockArt from '@/components/admin/BlockArt.vue';

const gallery = ref<Gallery>(emptyGallery());
const galleryFailed = ref(false);
const galleryLoading = ref(false);
function listingSource<T>(path: string, initial: T) {
  const data = shallowRef<T>(initial);
  const failed = ref(false);
  const loading = ref(false);
  async function load() {
    if (loading.value) return;
    loading.value = true;
    try {
      data.value = await api<T>(path);
      failed.value = false;
    } catch {
      failed.value = true;
    } finally {
      loading.value = false;
    }
  }
  return { data, failed, loading, load };
}
const {
  data: promotions,
  failed: promotionsFailed,
  loading: promotionsLoading,
  load: getPromotions,
} = listingSource<Promotions>('/admin/promotions', {
  options: PromotionOptions.parse({}),
  items: [],
});
const {
  data: products,
  failed: productsFailed,
  loading: productsLoading,
  load: getProducts,
} = listingSource<Products>('/admin/products', { options: ProductOptions.parse({}), items: [] });
const route = useRoute();
const router = useRouter();
const library = ref<HTMLDialogElement>();
const compactPreview = ref(false);
const wide = useMediaQuery('(min-width: 1171px)');
const wideEditor = useMediaQuery('(min-width: 941px)');
const showMobilePreview = ref(false);
const mobilePreview = ref<HTMLDialogElement>();
const activeId = ref('');
const galleryForm = ref<GalleryBlock>(GalleryBlock.parse({}));
const promotionForm = ref<PromotionBlock>(PromotionBlock.parse({}));
const productForm = ref<ProductBlock>(ProductBlock.parse({}));
const blankFaq = (): BlockPayloadByType['faq'] => ({
  title: 'Перед визитом',
  items: [{ question: '', answer: '' }],
});
const faq = ref(blankFaq());

const store = useBlocksStore();
const site = useSiteStore();
const auth = useAuthStore();
const dialog = useDialog();
const message = ref<{ type: 'ok' | 'error'; text: string } | null>(null);

const editing = ref<null | { kind: 'existing'; block: BlockBase } | { kind: 'new' }>(null);
const formSaving = ref(false);
const formError = ref('');

// Per-type form state. When editing we copy values into these refs.
const newType = ref<BlockType>('hero');
const editType = computed(() =>
  editing.value?.kind === 'existing' ? editing.value.block.type : newType.value,
);
const focusId = computed(() =>
  editing.value?.kind === 'existing' ? editing.value.block.id : 'draft',
);
const motion = ref(true);
const heroForm = ref(HeroBlock.parse({}));
const statsForm = ref<StatItem[]>([]);
const advForm = ref<AdvantageItem[]>([]);
// Section-level copy for the advantages block (title / subtitle /
// description). These mirror the same trio the services section
// uses; they're optional so the existing blocks (which only carry
// `items`) keep working without an admin round-trip.
const advMetaForm = ref<{ title: string; subtitle: string; description: string }>({
  title: '',
  subtitle: '',
  description: '',
});
const ctaForm = ref<CtaStripPayload>(emptyCta());

function emptyCta(): CtaStripPayload {
  return { eyebrow: '', title: '', lead: '' };
}

// Work on a copy. Cancelling a reorder or replacement leaves the saved block alone.
const heroPhotos = ref<string[]>([]);
const photoIndex = ref(0);
const photoLabel = computed(() => {
  if (!photoIndex.value) return 'Фотография обложки';
  return heroPhotos.value[photoIndex.value]
    ? 'Фотография ' + (photoIndex.value + 1)
    : 'Новая фотография';
});

function movePhoto(direction: -1 | 1) {
  const current = photoIndex.value;
  const target = current + direction;
  const photos = heroPhotos.value;
  if (!photos[target] || !photos[current]) return;
  [photos[current], photos[target]] = [photos[target], photos[current]];
  photoIndex.value = target;
}

function removePhoto() {
  if (photoIndex.value === 0) {
    // Keep extra photos in the draft until Save in case the first photo is replaced.
    heroPhotos.value[0] = '';
  } else {
    heroPhotos.value.splice(photoIndex.value, 1);
    photoIndex.value = Math.min(photoIndex.value, heroPhotos.value.length - 1);
  }
}

const heroImageUploading = ref(false);
async function uploadHeroImage(file: File) {
  if (heroImageUploading.value || formSaving.value) return;
  heroImageUploading.value = true;
  formError.value = '';
  try {
    const body = new FormData();
    body.append('file', file);
    const data = await api<{ url: string }>('/admin/media', { method: 'POST', body });
    heroPhotos.value[photoIndex.value] = data.url;
  } catch (e) {
    formError.value = e instanceof ApiError ? e.message : 'Не удалось загрузить обложку';
  } finally {
    heroImageUploading.value = false;
  }
}

const sortedBlocks = computed(() => [...store.blocks].sort((a, b) => a.order - b.order));

const TYPE_LABEL: Record<BlockType, string> = {
  hero: 'Обложка',
  stats: 'Статистика',
  advantages: 'Преимущества',
  'cta-strip': 'Запись',
  gallery: 'Фото и видео',
  promotions: 'Акции',
  products: 'Товары',
  catalogue: 'Услуги',
  faq: 'Вопросы и ответы',
};

const choices: { type: BlockType; purpose: string }[] = [
  { type: 'gallery', purpose: 'Показать результат работы мастеров и дать ссылку на весь альбом.' },
  { type: 'products', purpose: 'Собрать подборку средств и дать ссылку на весь каталог.' },
  { type: 'promotions', purpose: 'Выбрать акции для главной и дать ссылку на все предложения.' },
  { type: 'faq', purpose: 'Ответить на вопросы о подготовке к визиту, записи и переносе.' },
  { type: 'hero', purpose: 'Представить салон с помощью обложки, заголовка и кнопок.' },
  { type: 'advantages', purpose: 'Рассказать, как проходит визит и что входит в услугу.' },
  { type: 'stats', purpose: 'Поделиться подтверждёнными цифрами о салоне.' },
  { type: 'cta-strip', purpose: 'Предложить запись, когда гость уже выбрал услугу.' },
];
const headers = () => ({ 'If-Match': String(store.revision) });
function enabled(b: BlockBase) {
  return b.type === 'catalogue' ? site.settings.pages.homeServicesSectionEnabled : b.enabled;
}
function unavailable(type: BlockType) {
  if (type === 'catalogue' && !auth.canOpen('services')) return true;
  return (
    (type === 'gallery' && (galleryFailed.value || galleryLoading.value)) ||
    (type === 'products' && (productsFailed.value || productsLoading.value)) ||
    (type === 'promotions' && (promotionsFailed.value || promotionsLoading.value))
  );
}
function reason(b: BlockBase) {
  if (b.type === 'catalogue' && !auth.canOpen('services'))
    return 'Услуги настраивает администратор';
  if (b.type === 'catalogue' && site.error) return 'Настройки услуг недоступны';
  if (b.type === 'catalogue' && !site.settings.pages.servicesEnabled)
    return 'Модуль услуг выключен';
  if (b.type === 'gallery') {
    if (galleryLoading.value) return 'Загружаем работы…';
    if (galleryFailed.value) return 'Галерея недоступна';
    if (!gallery.value.options.enabled) return 'Модуль выключен';
    if (!chooseWorks(gallery.value.items, b.payload).length) return 'Нет работ для показа';
  }
  if (b.type === 'products') {
    if (productsLoading.value) return 'Загружаем товары…';
    if (productsFailed.value) return 'Товары недоступны';
    if (!products.value.options.enabled) return 'Модуль выключен';
    if (!b.payload.selection.length) return 'Товары не выбраны';
    if (!selectedProducts(products.value.items, b.payload.selection).length)
      return 'Все товары подборки в архиве';
  }
  if (b.type === 'promotions') {
    if (promotionsFailed.value) return 'Акции недоступны';
    if (!promotions.value.options.enabled) return 'Модуль выключен';
    if (!b.payload.selection.length) return 'Акции не выбраны';
    if (!selectedPromotions(promotions.value.items, b.payload.selection, 'page').length)
      return 'Нет действующих акций в подборке';
  }
  return '';
}
const visibleCount = computed(
  () => sortedBlocks.value.filter((b) => enabled(b) && !reason(b)).length,
);
const draftBlocks = computed<BlockBase[]>(() => {
  if (!editing.value) return sortedBlocks.value;
  const type = editType.value;
  const draft = {
    id: focusId.value,
    type,
    enabled: true,
    order: 0,
    payload: { ...buildPayload(type), motion: motion.value },
  } as BlockBase;
  return editing.value.kind === 'existing'
    ? sortedBlocks.value.map((b) => (b.id === draft.id ? draft : b))
    : [...sortedBlocks.value, draft];
});
function editFromPreview(id: string) {
  if (busy.value) return;
  const block = sortedBlocks.value.find((b) => b.id === id);
  if (!block || unavailable(block.type)) return;
  mobilePreview.value?.close();
  if (block.type === 'catalogue') void router.push('/admin/services');
  else openEdit(block);
}
function flash(type: 'ok' | 'error', text: string) {
  message.value = { type, text };
  setTimeout(() => {
    if (message.value?.text === text) message.value = null;
  }, 4000);
}

// Do not start an admin refresh after navigation back to the public homepage.
let disposed = false;
onBeforeUnmount(() => {
  disposed = true;
});

async function refreshBlocks() {
  if (!disposed) await store.fetchAdmin();
}

const changing = ref(false);
const busy = computed(
  () => changing.value || store.loading || formSaving.value || heroImageUploading.value,
);
const drawer = ref<HTMLDialogElement>();
function openDrawer() {
  nextTick(() => drawer.value?.showModal());
}

const { startDrag, dragOver, endDrag, dropOn, dragClasses } = useRowDrag(moveBlock);
async function moveBlock(block: BlockBase, destination: -1 | 1 | string) {
  if (busy.value || store.error) return;
  const orderedIds = orderedIdsAfterMove(sortedBlocks.value, block.id, destination);
  if (orderedIds) await reorder(orderedIds, block.id);
}
const previousOrder = ref<string[]>();
async function reorder(orderedIds: string[], id: string, undo = false) {
  if (busy.value || store.error) return;
  changing.value = true;
  try {
    await api('/admin/blocks/reorder', {
      method: 'POST',
      headers: headers(),
      body: { orderedIds },
    });
    previousOrder.value = undo ? undefined : sortedBlocks.value.map((b) => b.id);
    activeId.value = id;
    flash('ok', undo ? 'Порядок восстановлен' : 'Порядок сохранён');
  } catch (e) {
    flash('error', e instanceof ApiError ? e.message : 'Не удалось изменить порядок блоков');
  } finally {
    await refreshBlocks();
    changing.value = false;
  }
}

async function toggleEnabled(b: BlockBase) {
  if (busy.value) return;
  changing.value = true;
  try {
    if (b.type === 'catalogue') {
      const next = !enabled(b);
      await api('/admin/site/visibility', {
        method: 'PUT',
        body: { homeServicesSectionEnabled: next },
      });
      site.settings.pages.homeServicesSectionEnabled = next;
    } else {
      const result = await api<{ revision: number }>('/admin/blocks/' + b.id, {
        method: 'PATCH',
        headers: headers(),
        body: { enabled: !b.enabled },
      });
      b.enabled = !b.enabled;
      store.revision = result.revision;
    }
    activeId.value = enabled(b) && !reason(b) ? b.id : '';
    if (b.type === 'catalogue' && enabled(b) && !site.settings.pages.servicesEnabled) {
      flash('ok', 'Блок появится на главной, когда вы включите модуль «Услуги и цены»');
    } else {
      flash('ok', !enabled(b) ? 'Блок скрыт' : reason(b) || 'Блок показан на главной');
    }
  } catch (e) {
    flash('error', e instanceof ApiError ? e.message : 'Не удалось обновить блоки');
  } finally {
    changing.value = false;
  }
}

async function deleteBlock(b: BlockBase) {
  const ok = await dialog.confirmDanger({
    title: 'Удалить блок?',
    message: `Блок «${TYPE_LABEL[b.type]}» будет удалён без возможности восстановления.`,
  });
  if (!ok || busy.value) return;
  changing.value = true;
  try {
    await api('/admin/blocks/' + b.id, { method: 'DELETE', headers: headers() });
    previousOrder.value = undefined;
    await refreshBlocks();
    flash('ok', 'Блок удалён');
  } catch (e) {
    flash('error', e instanceof ApiError ? e.message : 'Не удалось обновить блоки');
  } finally {
    changing.value = false;
  }
}

function openEdit(b: BlockBase) {
  if (unavailable(b.type)) return;
  compactPreview.value = false;
  activeId.value = enabled(b) && !reason(b) ? b.id : '';
  editing.value = { kind: 'existing', block: b };
  formError.value = '';
  populateForm(b);
  openDrawer();
}
function openCreate(type: BlockType) {
  library.value?.close();
  compactPreview.value = false;
  galleryForm.value = GalleryBlock.parse({});
  promotionForm.value = PromotionBlock.parse({});
  productForm.value = ProductBlock.parse({});
  faq.value = blankFaq();
  editing.value = { kind: 'new' };
  formError.value = '';
  newType.value = type;
  motion.value = true;
  photoIndex.value = 0;
  heroPhotos.value = [];
  heroForm.value = HeroBlock.parse({});
  statsForm.value = [{ value: '', label: '' }];
  advForm.value = [{ icon: '', title: '', description: '' }];
  advMetaForm.value = { title: '', subtitle: '', description: '' };
  ctaForm.value = emptyCta();
  openDrawer();
}
function closeEdit() {
  if (heroImageUploading.value || formSaving.value) return;
  drawer.value?.close();
  editing.value = null;
  formError.value = '';
}
function populateForm(b: BlockBase) {
  motion.value = b.payload.motion !== false;
  if (b.type === 'promotions') promotionForm.value = PromotionBlock.parse(b.payload);
  if (b.type === 'products') productForm.value = ProductBlock.parse(b.payload);
  if (b.type === 'gallery')
    galleryForm.value = { ...b.payload, selection: [...b.payload.selection] };
  if (b.type === 'faq')
    faq.value = { title: b.payload.title, items: b.payload.items.map((i) => ({ ...i })) };
  if (b.type === 'hero') {
    photoIndex.value = 0;
    heroPhotos.value = b.payload.imageUrl ? [b.payload.imageUrl, ...(b.payload.slides ?? [])] : [];
    heroForm.value = {
      ...HeroBlock.parse({}),
      ...b.payload,
      // An explicitly cleared title follows the brand, including after a later edit.
      title:
        b.payload.titleBefore?.trim() || b.payload.titleAccent?.trim()
          ? heroTitle(b.payload, site.settings.brand.name)
          : (b.payload.title ?? ''),
      // PATCH merges fields, so clear both old parts in the draft before saving.
      titleBefore: '',
      titleAccent: '',
    };
  } else if (b.type === 'stats') {
    const items = b.payload.items;
    statsForm.value = Array.isArray(items) ? items.map((x) => ({ ...x })) : [];
  } else if (b.type === 'advantages') {
    const items = b.payload.items;
    advForm.value = Array.isArray(items) ? items.map((x) => ({ ...x })) : [];
    advMetaForm.value = {
      title: b.payload.title ?? '',
      subtitle: b.payload.subtitle ?? '',
      description: b.payload.description ?? '',
    };
  } else if (b.type === 'cta-strip') ctaForm.value = { ...emptyCta(), ...b.payload };
}

function buildPayload(type: BlockType) {
  if (type === 'gallery') return galleryForm.value;
  if (type === 'promotions') return promotionForm.value;
  if (type === 'products') return productForm.value;
  if (type === 'faq') return faq.value;
  if (type === 'hero') {
    const [imageUrl = '', ...slides] = heroPhotos.value;
    return { ...heroForm.value, imageUrl, slides: imageUrl ? slides : [] };
  }
  if (type === 'stats') {
    return { items: statsForm.value.filter((s) => s.value || s.label) };
  }
  if (type === 'advantages') {
    return {
      title: advMetaForm.value.title,
      subtitle: advMetaForm.value.subtitle,
      description: advMetaForm.value.description,
      items: advForm.value.filter((a) => a.title || a.description || a.icon),
    };
  }
  return { ...ctaForm.value };
}

async function save() {
  if (!editing.value || busy.value) return;
  const type = editing.value.kind === 'existing' ? editing.value.block.type : newType.value;
  if (unavailable(type)) return;
  if (type === 'hero') {
    const h = heroForm.value;
    if (
      Boolean(h.secondaryCtaLabel) !== Boolean(h.secondaryCtaHref) ||
      h.secondaryCtaHref === '#'
    ) {
      formError.value = 'Для второй кнопки укажите текст и ссылку или очистите оба поля.';
      return;
    }
  }
  if (type === 'stats' && statsForm.value.some((s) => !s.value || !s.label)) {
    formError.value = 'Заполните значение и подпись каждого показателя.';
    return;
  }
  if (type === 'advantages' && advForm.value.some((a) => !a.title)) {
    formError.value = 'Введите название каждого преимущества.';
    return;
  }
  if (type === 'cta-strip' && !ctaForm.value.title) {
    formError.value = 'Введите заголовок блока записи.';
    return;
  }
  if (
    type === 'gallery' &&
    galleryForm.value.source === 'manual' &&
    !galleryForm.value.selection.length
  ) {
    formError.value = 'Выберите хотя бы одну работу или переключитесь на последние.';
    return;
  }
  if (
    type === 'faq' &&
    (!faq.value.title.trim() ||
      faq.value.items.some((item) => !item.question.trim() || !item.answer.trim()))
  ) {
    formError.value = 'Заполните заголовок, вопросы и ответы.';
    return;
  }
  formSaving.value = true;
  formError.value = '';
  try {
    const payload = { ...buildPayload(type), motion: motion.value };
    if (editing.value.kind === 'existing') {
      const b = editing.value.block;
      await api(`/admin/blocks/${b.id}`, {
        method: 'PATCH',
        headers: headers(),
        body: { payload },
      });
      flash('ok', 'Блок сохранён');
    } else {
      const created = await api<{ block: BlockBase }>('/admin/blocks', {
        method: 'POST',
        headers: headers(),
        body: {
          type: newType.value,
          enabled: true,
          order: (sortedBlocks.value.at(-1)?.order ?? -1) + 1,
          payload,
        },
      });
      previousOrder.value = undefined;
      activeId.value = created.block.id;
      flash('ok', 'Блок создан');
    }
    await refreshBlocks();
  } catch (e) {
    formError.value = e instanceof ApiError ? e.message : 'Не удалось сохранить блок';
    return;
  } finally {
    formSaving.value = false;
  }
  closeEdit();
}

async function resetDefaults() {
  const ok = await dialog.confirmDanger({
    title: 'Сбросить все блоки?',
    message:
      'Вместо всех текущих блоков появится исходная версия главной страницы. Отменить это действие нельзя.',
    confirmLabel: 'Сбросить',
  });
  if (!ok || busy.value) return;
  changing.value = true;
  try {
    await api('/admin/blocks/reset-defaults', { method: 'POST', headers: headers() });
    previousOrder.value = undefined;
    await refreshBlocks();
    flash('ok', 'Исходные блоки восстановлены');
  } catch (e) {
    flash('error', e instanceof ApiError ? e.message : 'Не удалось обновить блоки');
  } finally {
    changing.value = false;
  }
}

function addStatRow() {
  statsForm.value.push({ value: '', label: '' });
}
function removeStatRow(i: number) {
  statsForm.value.splice(i, 1);
}
function addAdvRow() {
  advForm.value.push({ icon: '', title: '', description: '' });
}
function removeAdvRow(i: number) {
  advForm.value.splice(i, 1);
}

const summary = (b: BlockBase): string => {
  if (b.type === 'hero') return heroTitle(b.payload, site.settings.brand.name);
  if (b.type === 'stats') return b.payload.items.map((s) => s.value + ' ' + s.label).join(' · ');
  if (b.type === 'advantages')
    return b.payload.title || b.payload.items.map((a) => a.title).join(' · ');
  if (b.type === 'catalogue') return site.settings.servicesSection.title || 'Витрина каталога';
  if (b.type === 'gallery') return b.payload.title || gallery.value.options.title;
  if (b.type === 'promotions') return b.payload.title || promotions.value.options.title;
  if (b.type === 'products') return b.payload.title || products.value.options.title;
  if (b.type === 'faq') return b.payload.title;
  if (b.type === 'cta-strip') return b.payload.title;
  return '';
};

async function getGallery() {
  if (galleryLoading.value) return;
  galleryLoading.value = true;
  galleryFailed.value = false;
  try {
    gallery.value = await api<Gallery>('/admin/gallery');
    site.galleryTitle = gallery.value.options.title;
  } catch {
    galleryFailed.value = true;
  } finally {
    galleryLoading.value = false;
  }
}
onMounted(async () => {
  await Promise.all([refreshBlocks(), getGallery(), getPromotions(), getProducts(), site.fetch()]);
  if (disposed || store.error) return;
  const block = sortedBlocks.value.find((b) => b.id === route.query.edit);
  const target = route.query.edit;
  if ((target === 'promotions' || target === 'products') && !unavailable(target)) {
    const first = sortedBlocks.value.find((b) => b.type === target);
    if (first) openEdit(first);
    else openCreate(target);
  } else if (
    block?.type === 'gallery' ||
    block?.type === 'promotions' ||
    block?.type === 'products'
  )
    openEdit(block);
  else if (route.query.add === 'gallery' && !galleryFailed.value) openCreate('gallery');
  else if (route.query.focus === 'catalogue') {
    const catalogue = sortedBlocks.value.find((b) => b.type === 'catalogue');
    if (catalogue && enabled(catalogue) && !reason(catalogue)) activeId.value = catalogue.id;
    await nextTick();
    if (disposed) return;
    const toggle = document.getElementById('catalogue-visibility');
    toggle?.focus({ preventScroll: true });
    toggle?.closest('li')?.scrollIntoView({ block: 'center' });
  }
  if (route.query.edit || route.query.add) void router.replace({ path: route.path, query: {} });
});
</script>

<template>
  <div class="admin-blocks">
    <header class="page-head">
      <div>
        <h1>Главная страница</h1>
        <p class="page-sub">
          Перетаскивайте блоки или меняйте порядок кнопками. Порядок и видимость сохраняются сразу.
        </p>
      </div>
      <div class="page-actions">
        <button
          type="button"
          class="btn compact"
          @click="
            showMobilePreview = true;
            mobilePreview?.showModal();
          "
        >
          Предпросмотр
        </button>
        <button
          class="btn btn--primary"
          :disabled="busy || !!store.error"
          @click="library?.showModal()"
        >
          <Plus :size="18" aria-hidden="true" />
          Добавить блок
        </button>
      </div>
    </header>
    <div v-if="message" role="status" :class="['flash', 'flash--' + message.type]">
      {{ message.text }}
    </div>
    <div v-if="galleryFailed" class="alert">
      Не удалось загрузить галерею. <button class="btn" @click="getGallery">Повторить</button>
    </div>
    <div v-if="promotionsFailed" class="alert" role="alert">
      Не удалось загрузить акции.
      <button class="btn" :disabled="promotionsLoading" @click="getPromotions">Повторить</button>
    </div>
    <div v-if="productsFailed" class="alert" role="alert">
      Не удалось загрузить товары.
      <button class="btn" :disabled="productsLoading" @click="getProducts">Повторить</button>
    </div>
    <div v-if="site.error" class="alert" role="alert">
      Не удалось загрузить настройки сайта.
      <button class="btn" @click="site.fetch(true)">Повторить</button>
    </div>
    <div v-if="store.loading && !sortedBlocks.length" class="alert">Загружаем…</div>
    <div v-else-if="store.error" class="alert">
      {{ store.error }} <button class="btn" @click="refreshBlocks">Повторить</button>
    </div>
    <div v-else class="builder">
      <div class="structure">
        <div class="structure-head">
          <strong>На странице · {{ visibleCount }} из {{ sortedBlocks.length }}</strong>
          <button
            v-if="previousOrder"
            :disabled="busy"
            class="link-btn"
            @click="reorder(previousOrder, activeId, true)"
          >
            Отменить перенос
          </button>
        </div>
        <ul class="block-list">
          <li
            v-for="(b, idx) in sortedBlocks"
            :key="b.id"
            class="block-row"
            :class="[dragClasses(b), { 'block-row--off': !enabled(b) || reason(b) }]"
            @dragover="dragOver($event, b)"
            @drop.prevent="dropOn(b)"
          >
            <OrderControls
              class="block-row__order"
              handle-title="Перетащить блок"
              :disabled="busy"
              :first="idx === 0"
              :last="idx === sortedBlocks.length - 1"
              @move="moveBlock(b, $event)"
              @dragstart="startDrag($event, b)"
              @dragend="endDrag"
            />
            <button
              type="button"
              class="block-row__main"
              :aria-label="'Настроить блок «' + summary(b) + '»'"
              :disabled="busy || unavailable(b.type)"
              @click="editFromPreview(b.id)"
            >
              <BlockArt
                :type="b.type"
                :photo="b.type === 'hero' ? b.payload.imageUrl : undefined"
                :work="b.type === 'gallery' ? chooseWorks(gallery.items, b.payload)[0] : undefined"
              />
              <span class="block-copy">
                <span :class="['tag', 'tag--' + b.type]">{{ TYPE_LABEL[b.type] }}</span>
                <strong class="block-row__summary">{{ summary(b) }}</strong>
              </span>
            </button>
            <button
              class="status-toggle"
              :id="b.type === 'catalogue' ? 'catalogue-visibility' : undefined"
              :aria-description="
                b.type === 'catalogue'
                  ? 'Блок услуг на главной. ' + reason(b)
                  : reason(b) || undefined
              "
              :disabled="
                busy ||
                unavailable(b.type) ||
                (b.type === 'catalogue' && (!site.settings.loaded || !!site.error))
              "
              :aria-pressed="enabled(b)"
              @click="toggleEnabled(b)"
              :title="enabled(b) ? 'Скрыть блок' : 'Показать блок'"
            >
              <SwitchTrack :checked="enabled(b)" />{{
                enabled(b) ? (reason(b) ? 'Автопоказ' : 'На сайте') : 'Скрыт'
              }}
            </button>
            <div class="block-row__actions">
              <RouterLink
                v-if="b.type === 'catalogue' && auth.canOpen('services')"
                class="link-btn"
                to="/admin/services"
                >Настроить услуги</RouterLink
              >
              <button
                v-else-if="b.type !== 'catalogue'"
                class="link-btn"
                :disabled="busy || unavailable(b.type)"
                @click="openEdit(b)"
              >
                Изменить
              </button>
              <RouterLink v-if="b.type === 'gallery'" class="link-btn" to="/admin/gallery"
                >Галерея</RouterLink
              >
              <RouterLink v-if="b.type === 'promotions'" class="link-btn" to="/admin/promotions"
                >Управлять акциями</RouterLink
              >
              <RouterLink v-if="b.type === 'products'" class="link-btn" to="/admin/products"
                >Управлять товарами</RouterLink
              >
              <span v-if="reason(b)" class="reason">{{ reason(b) }}</span>
              <button
                v-if="b.type !== 'catalogue'"
                class="icon-btn icon-btn--danger"
                :disabled="busy"
                aria-label="Удалить блок"
                @click="deleteBlock(b)"
                title="Удалить блок"
              >
                <Trash2 :size="18" aria-hidden="true" />
              </button>
            </div>
          </li>
        </ul>
        <div class="bottom">
          <button class="btn" :disabled="busy" @click="library?.showModal()">
            <Plus :size="18" aria-hidden="true" />
            Добавить в конец
          </button>
          <button class="reset" :disabled="busy" @click="resetDefaults">
            Восстановить исходные блоки
          </button>
        </div>
      </div>
      <PagePreview
        v-if="wide && !editing"
        class="desktop-preview"
        :blocks="sortedBlocks"
        :gallery="gallery"
        :promotions="promotions"
        :products="products"
        :focus-id="activeId"
        @edit="editFromPreview"
      />
    </div>

    <Teleport to="body">
      <dialog
        ref="mobilePreview"
        @close="showMobilePreview = false"
        class="mobile-preview"
        aria-label="Предпросмотр страницы"
      >
        <button class="btn" @click="mobilePreview?.close()">Закрыть</button>
        <PagePreview
          v-if="showMobilePreview"
          :blocks="sortedBlocks"
          :gallery="gallery"
          :promotions="promotions"
          :products="products"
          @edit="editFromPreview"
        />
      </dialog>
      <dialog
        ref="library"
        class="options"
        aria-labelledby="library-title"
        @click.self="library?.close()"
      >
        <header class="drawer__head">
          <h2 id="library-title">Добавить блок</h2>
          <button class="icon-btn" @click="library?.close()" aria-label="Закрыть">
            <X :size="20" aria-hidden="true" />
          </button>
        </header>
        <div class="choices">
          <button
            v-for="option in choices"
            :key="option.type"
            :disabled="unavailable(option.type)"
            type="button"
            :data-type="option.type"
            @click="openCreate(option.type)"
          >
            <BlockArt :type="option.type" />
            <strong>{{ TYPE_LABEL[option.type] }}</strong>
            <span>{{ option.purpose }}</span>
          </button>
        </div>
      </dialog>
      <dialog
        v-if="editing"
        ref="drawer"
        class="drawer"
        aria-labelledby="block-title"
        @cancel.prevent="closeEdit"
      >
        <div class="editor-grid">
          <form
            class="drawer__body"
            :class="{ 'show-preview': compactPreview }"
            @submit.prevent="save"
            @input="formError = ''"
          >
            <header class="drawer__head">
              <h2 id="block-title">{{ TYPE_LABEL[editType] }}</h2>
              <button
                type="button"
                class="btn compact"
                :aria-label="compactPreview ? 'К форме' : 'Предпросмотр'"
                @click="compactPreview = !compactPreview"
              >
                <component :is="compactPreview ? Pencil : Eye" :size="20" aria-hidden="true" />
                <span>{{ compactPreview ? 'К форме' : 'Предпросмотр' }}</span>
              </button>
              <button
                type="button"
                class="icon-btn"
                :disabled="busy"
                @click="closeEdit"
                aria-label="Закрыть"
              >
                <X :size="20" aria-hidden="true" />
              </button>
            </header>
            <fieldset
              v-show="wideEditor || !compactPreview"
              :disabled="formSaving || heroImageUploading"
            >
              <p v-if="editing.kind === 'existing' && !editing.block.enabled" class="field__hint">
                Блок скрыт. Сохранение настроек не включит его на сайте.
              </p>
              <label class="field field--toggle">
                <input v-model="motion" type="checkbox" class="field__checkbox" />
                <span class="field__label">Анимация блока</span>
              </label>

              <GalleryFields
                v-if="editType === 'gallery'"
                v-model="galleryForm"
                :gallery="gallery"
              />
              <PromotionFields
                v-else-if="editType === 'promotions'"
                v-model="promotionForm"
                :promotions="promotions"
                :loading="promotionsLoading"
                :failed="promotionsFailed"
                @refresh="getPromotions"
              />
              <ProductFields
                v-else-if="editType === 'products'"
                v-model="productForm"
                :products="products"
                :loading="productsLoading"
                :failed="productsFailed"
                @refresh="getProducts"
              />
              <template v-else-if="editType === 'faq'">
                <Field label="Заголовок блока"
                  ><input v-model="faq.title" maxlength="120" class="field__input" required
                /></Field>
                <p class="field__hint">
                  Коротко ответьте на вопросы, которые гости задают до записи. На сайте ответ
                  откроется по нажатию.
                </p>
                <div v-for="(pair, i) in faq.items" :key="i" class="faq-pair">
                  <Field label="Вопрос"
                    ><input
                      v-model="pair.question"
                      placeholder="Как подготовиться к окрашиванию?"
                      maxlength="200"
                      required
                      class="field__input"
                  /></Field>
                  <Field label="Ответ">
                    <textarea
                      v-model="pair.answer"
                      maxlength="1000"
                      required
                      rows="3"
                      class="field__input"
                    />
                  </Field>
                  <div>
                    <button
                      type="button"
                      class="link-btn"
                      :disabled="!i"
                      @click="faq.items.splice(i - 1, 0, ...faq.items.splice(i, 1))"
                    >
                      <ArrowUp :size="16" aria-hidden="true" /> Выше
                    </button>
                    <button
                      type="button"
                      class="link-btn"
                      :disabled="i === faq.items.length - 1"
                      @click="faq.items.splice(i + 1, 0, ...faq.items.splice(i, 1))"
                    >
                      <ArrowDown :size="16" aria-hidden="true" /> Ниже
                    </button>
                    <button
                      type="button"
                      class="link-btn"
                      :disabled="faq.items.length === 1"
                      @click="faq.items.splice(i, 1)"
                    >
                      <Trash2 :size="16" aria-hidden="true" /> Удалить вопрос
                    </button>
                  </div>
                </div>
                <button
                  type="button"
                  class="btn"
                  :disabled="faq.items.length >= 12"
                  @click="faq.items.push({ question: '', answer: '' })"
                >
                  <Plus :size="18" aria-hidden="true" /> Добавить вопрос
                </button>
              </template>
              <!-- HERO -->
              <template v-else-if="editType === 'hero'">
                <section class="gallery" aria-label="Фотографии обложки">
                  <p class="field__hint">
                    Загрузите до {{ MAX_HERO_PHOTOS }} широких фото. Первое станет обложкой,
                    остальные можно будет листать на сайте.
                  </p>
                  <div v-if="heroPhotos[0]" class="gallery__strip">
                    <button
                      v-for="(url, i) in heroPhotos"
                      :key="i"
                      type="button"
                      :aria-label="'Выбрать фото ' + (i + 1)"
                      :aria-pressed="i === photoIndex"
                      @click="photoIndex = i"
                    >
                      <img :src="url" alt="" />
                    </button>
                    <button
                      v-if="heroPhotos.length < MAX_HERO_PHOTOS"
                      type="button"
                      class="gallery__add"
                      :aria-pressed="photoIndex === heroPhotos.length"
                      @click="photoIndex = heroPhotos.length"
                    >
                      <Plus :size="18" aria-hidden="true" /> Добавить фото
                    </button>
                  </div>
                  <ImageUploader
                    :key="photoIndex"
                    :label="photoLabel"
                    :model-value="heroPhotos[photoIndex]"
                    :uploading="heroImageUploading"
                    @file="uploadHeroImage"
                    @clear="removePhoto"
                  >
                    <template v-if="heroPhotos[photoIndex] && heroPhotos.length > 1">
                      <button
                        type="button"
                        class="btn"
                        :disabled="photoIndex === 0"
                        aria-label="Переместить фото влево"
                        title="Переместить фото влево"
                        @click="movePhoto(-1)"
                      >
                        <ArrowLeft :size="18" aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        class="btn"
                        :disabled="photoIndex === heroPhotos.length - 1"
                        aria-label="Переместить фото вправо"
                        title="Переместить фото вправо"
                        @click="movePhoto(1)"
                      >
                        <ArrowRight :size="18" aria-hidden="true" />
                      </button>
                    </template>
                  </ImageUploader>
                  <p
                    v-if="!heroPhotos[0] && heroPhotos.length > 1"
                    class="field__hint"
                    role="status"
                  >
                    Сохранение без обложки уберёт все фото из блока. Загрузите новое первое фото,
                    чтобы оставить остальные.
                  </p>
                </section>

                <div class="row">
                  <label class="field">
                    <span class="field__label">Расположение по вертикали</span>
                    <NativeSelect v-model="heroForm.textAlign">
                      <option value="top">Сверху</option>
                      <option value="center">По центру</option>
                      <option value="bottom">Снизу</option>
                    </NativeSelect>
                  </label>
                  <label class="field">
                    <span class="field__label">Расположение по горизонтали</span>
                    <NativeSelect v-model="heroForm.textAlignHorizontal">
                      <option value="left">Слева</option>
                      <option value="center">По центру</option>
                      <option value="right">Справа</option>
                    </NativeSelect>
                  </label>
                  <label class="field">
                    <span class="field__label">Прокрутка вниз</span>
                    <NativeSelect v-model="heroForm.showScrollCue">
                      <option :value="true">Показывать</option>
                      <option :value="false">Скрыть</option>
                    </NativeSelect>
                  </label>
                  <label class="field field--toggle">
                    <input
                      id="hero-show-overlay"
                      v-model="heroForm.showOverlay"
                      type="checkbox"
                      class="field__checkbox"
                    />
                    <span class="field__label">Усилить подложку под текстом</span>
                  </label>
                </div>

                <label class="field">
                  <span class="field__label">Текст над заголовком</span>
                  <input maxlength="80" v-model.trim="heroForm.eyebrow" class="field__input" />
                </label>

                <label class="field">
                  <span class="field__label">Заголовок</span>
                  <input
                    v-model.trim="heroForm.title"
                    maxlength="300"
                    :placeholder="site.settings.brand.name"
                    class="field__input"
                  />
                </label>

                <label class="field">
                  <span class="field__label">Подзаголовок</span>
                  <textarea
                    v-model.trim="heroForm.lead"
                    maxlength="500"
                    class="field__input"
                    rows="2"
                  />
                </label>
                <p class="field__hint">
                  Основная кнопка записи задаётся в настройках. Для дополнительной кнопки укажите
                  оба поля.
                </p>
                <div class="row">
                  <label class="field">
                    <span class="field__label">Кнопка 2 · текст</span>
                    <input
                      v-model.trim="heroForm.secondaryCtaLabel"
                      maxlength="40"
                      class="field__input"
                    />
                  </label>
                  <label class="field">
                    <span class="field__label">Кнопка 2 · ссылка</span>
                    <input
                      v-model.trim="heroForm.secondaryCtaHref"
                      maxlength="500"
                      class="field__input"
                    />
                  </label>
                </div>
              </template>

              <!-- STATS -->
              <template v-else-if="editType === 'stats'">
                <div class="repeater">
                  <div v-for="(s, i) in statsForm" :key="i" class="repeater__row">
                    <Field label="Значение"
                      ><input
                        v-model.trim="s.value"
                        required
                        maxlength="20"
                        class="field__input"
                        placeholder="12+"
                    /></Field>
                    <Field label="Подпись"
                      ><input
                        v-model.trim="s.label"
                        required
                        maxlength="120"
                        class="field__input"
                        placeholder="лет на рынке"
                    /></Field>
                    <button
                      type="button"
                      class="icon-btn icon-btn--danger"
                      :disabled="statsForm.length === 1"
                      aria-label="Удалить показатель"
                      @click="removeStatRow(i)"
                    >
                      <Trash2 :size="18" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    class="link-btn"
                    :disabled="statsForm.length >= 8"
                    @click="addStatRow"
                  >
                    <Plus :size="18" aria-hidden="true" /> Добавить показатель
                  </button>
                </div>
              </template>

              <!-- ADVANTAGES -->
              <template v-else-if="editType === 'advantages'">
                <div class="grid">
                  <Field label="Заголовок блока">
                    <input
                      v-model.trim="advMetaForm.title"
                      maxlength="200"
                      class="field__input"
                      placeholder="Почему выбирают нас"
                    />
                  </Field>
                  <Field label="Подзаголовок (над заголовком)">
                    <input
                      v-model.trim="advMetaForm.subtitle"
                      maxlength="200"
                      class="field__input"
                      placeholder="Преимущества"
                    />
                  </Field>
                  <Field label="Описание" class="field--full">
                    <textarea
                      v-model.trim="advMetaForm.description"
                      maxlength="800"
                      class="field__input"
                      rows="2"
                      placeholder="Коротко о чём этот блок: команда, материалы, сервис…"
                    />
                  </Field>
                </div>
                <div class="repeater repeater--advantages">
                  <div v-for="(a, i) in advForm" :key="i" class="repeater__row repeater__row--3">
                    <ContentIconField v-model="a.icon" :maxlength="20" />
                    <Field label="Название преимущества"
                      ><input
                        v-model.trim="a.title"
                        maxlength="120"
                        required
                        class="field__input"
                        placeholder="Заголовок"
                    /></Field>
                    <Field label="Описание преимущества">
                      <textarea
                        rows="2"
                        v-model.trim="a.description"
                        maxlength="400"
                        class="field__input"
                        placeholder="Описание"
                      />
                    </Field>
                    <button
                      type="button"
                      class="icon-btn icon-btn--danger"
                      :disabled="advForm.length === 1"
                      aria-label="Удалить преимущество"
                      @click="removeAdvRow(i)"
                    >
                      <Trash2 :size="18" aria-hidden="true" />
                    </button>
                  </div>
                  <button
                    type="button"
                    class="link-btn"
                    :disabled="advForm.length >= 8"
                    @click="addAdvRow"
                  >
                    <Plus :size="18" aria-hidden="true" /> Добавить преимущество
                  </button>
                </div>
              </template>

              <!-- CTA STRIP -->
              <template v-else-if="editType === 'cta-strip'">
                <label class="field">
                  <span class="field__label">Текст над заголовком</span>
                  <input v-model.trim="ctaForm.eyebrow" maxlength="80" class="field__input" />
                </label>
                <label class="field">
                  <span class="field__label">Заголовок</span>
                  <input
                    v-model.trim="ctaForm.title"
                    maxlength="200"
                    required
                    class="field__input"
                  />
                </label>
                <label class="field">
                  <span class="field__label">Подзаголовок</span>
                  <textarea
                    v-model.trim="ctaForm.lead"
                    maxlength="400"
                    class="field__input"
                    rows="2"
                  />
                </label>
                <p class="field__hint">Текст и ссылка кнопки записи задаются в настройках.</p>
              </template>
            </fieldset>

            <footer class="drawer__foot" v-show="wideEditor || !compactPreview">
              <div v-if="formError" class="flash flash--error" role="alert">{{ formError }}</div>
              <button type="button" class="btn" :disabled="busy" @click="closeEdit">Отмена</button>
              <button
                type="submit"
                class="btn btn--primary"
                :disabled="busy || unavailable(editType)"
              >
                {{ formSaving ? 'Сохраняем…' : 'Сохранить' }}
              </button>
            </footer>
          </form>
          <PagePreview
            v-if="wideEditor || compactPreview"
            class="draft-preview"
            :class="{ shown: compactPreview }"
            interactive
            :blocks="draftBlocks"
            :gallery="gallery"
            :promotions="promotions"
            :products="products"
            :focus-id="focusId"
          />
        </div>
      </dialog>
    </Teleport>
  </div>
</template>

<style scoped>
.admin-blocks {
  min-width: 0;
}
.page-head,
.bottom,
.page-actions,
.structure-head,
.block-row__actions,
.status-toggle,
.faq-pair > div {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.7rem;
}
.page-head,
.structure-head,
.bottom {
  justify-content: space-between;
}
.page-head {
  margin-bottom: 1.4rem;
}
.page-head h1 {
  font-size: clamp(2rem, 3vw, 2.6rem);
}
.page-sub {
  max-width: 56ch;
  font-size: 0.95rem;
}
.page-head .btn,
.bottom .btn {
  min-height: 44px;
}
.compact {
  display: none;
}
.structure-head {
  min-height: 2.8rem;
  margin-bottom: 0.6rem;
}
.builder {
  display: grid;
  gap: clamp(1rem, 2vw, 2rem);
  grid-template-columns: minmax(0, 1.08fr) minmax(0, 1fr);
  align-items: start;
}
.desktop-preview {
  position: sticky;
  top: 4.35rem;
  height: calc(100dvh - 5.35rem);
  max-height: 58rem;
}
.structure {
  min-width: 0;
}
.flash,
.alert {
  padding: 0.8rem 1rem;
  margin: 0 0 0.75rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 0.7rem;
}
.admin-blocks > .flash {
  position: fixed;
  bottom: 1.25rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  background: var(--color-text-primary);
  color: var(--color-surface-1);
  box-shadow: var(--shadow-lg);
  width: max-content;
  max-width: 90vw;
  pointer-events: none;
}
.admin-blocks > .flash--error {
  color: var(--on-danger);
  background: var(--color-danger);
}
.block-list {
  list-style: none;
  display: grid;
  gap: 0.75rem;
  grid-template-columns: minmax(0, 1fr);
}
.block-row {
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 1rem;
  box-shadow: var(--shadow-sm);
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.45rem 0.75rem;
  padding: 0.8rem 1rem 0.5rem 0.55rem;
  transition:
    background 0.15s,
    border-color 0.15s;
}
.block-row:hover {
  border-color: var(--color-border-strong);
}
.block-row:focus-within {
  border-color: var(--accent);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 18%, transparent);
}
.block-row--off {
  background: var(--color-surface-2);
  box-shadow: none;
}
.block-row--off .art {
  opacity: 0.68;
  filter: grayscale(0.65);
}
.block-row.is-dragging {
  opacity: 0.55;
}
.block-row.drop-target {
  border-color: var(--accent);
  background: var(--color-surface-3);
}
.block-row__order {
  align-self: stretch;
  grid-row: 1/3;
}
button:disabled {
  opacity: 0.4;
}
.block-row__main {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 0.85rem;
  text-align: left;
  align-items: center;
  min-width: 0;
  overflow-wrap: anywhere;
}
.block-row__main:hover strong {
  color: var(--color-link);
}
.block-copy {
  min-width: 0;
}
.tag {
  font-size: 0.875rem;
  font-weight: 550;
  color: var(--color-text-muted);
}
.block-row__summary {
  font-size: 1.04rem;
  display: -webkit-box;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  line-height: 1.4;
}
.status-toggle {
  font-size: 0.8rem;
  min-width: 4.5rem;
  flex-direction: column;
  justify-content: center;
  gap: 0.25rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.block-row__actions {
  grid-column: 2/-1;
  gap: 0.2rem 0.95rem;
  min-height: 36px;
  position: relative;
  padding-right: 2.25rem;
  border-top: 1px solid var(--color-border);
}
.block-row__actions .icon-btn {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 36px;
  height: 36px;
  color: var(--color-text-muted);
}
.block-row__actions .icon-btn:hover {
  color: var(--color-danger);
}
.reason {
  font-size: 0.82rem;
  color: var(--color-warning);
}
.link-btn {
  gap: 0.35rem;
  border: none;
  padding: 0;
  background: none;
}
.link-btn,
.reset {
  font-size: 0.9rem;
  font-weight: 650;
  color: var(--color-link);
  min-height: 36px;
  display: inline-flex;
  align-items: center;
  text-align: left;
}
.link-btn:enabled:hover,
a.link-btn:hover,
.reset:hover {
  text-decoration: underline;
  text-underline-offset: 0.22em;
}
.bottom {
  margin-top: 1.3rem;
}
.reset {
  font-size: 0.875rem;
  color: var(--color-text-muted);
  font-weight: 500;
}
dialog::backdrop {
  background: rgb(17 7 13 / 58%);
  backdrop-filter: blur(4px);
}
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  padding: 0;
  border: 0;
  border-radius: 1rem;
  color: var(--color-text-primary);
  background: var(--color-surface-1);
  max-width: none;
  max-height: none;
  overscroll-behavior: contain;
}
.options {
  width: min(45rem, 95vw);
  max-height: 92dvh;
}
.choices {
  display: grid;
  padding: 1.25rem;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
}
.choices button {
  display: grid;
  justify-items: start;
  align-content: start;
  text-align: left;
  gap: 0.5rem;
  border-radius: 0.8rem;
  border: 1px solid var(--color-border);
  padding: 1rem;
}
.choices button:hover {
  border-color: var(--color-accent);
  background: var(--color-surface-2);
}
.choices button > span:last-child {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.choices strong {
  font-size: 1.1rem;
}
.drawer {
  width: min(92vw, 78rem);
  height: 94dvh;
  overflow: hidden;
}
.editor-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.05fr);
  height: 100%;
  grid-template-rows: minmax(0, 1fr);
}
.drawer__body {
  overflow-y: auto;
  min-width: 0;
  overscroll-behavior: contain;
  display: flex;
  flex-direction: column;
}
.drawer__body > fieldset {
  flex: 1 0 auto;
  align-content: start;
  grid-template-columns: minmax(0, 1fr);
}
.drawer__head,
.drawer__foot {
  position: sticky;
  z-index: 2;
  display: flex;
  align-items: center;
  gap: 0.6rem;
  padding: 1rem 1.25rem;
  background: var(--color-surface-1);
  flex: none;
}
.drawer__head {
  top: 0;
  border-bottom: 1px solid var(--color-border);
}
.drawer__head h2 {
  font-size: 1.25rem;
  margin-right: auto;
  overflow-wrap: anywhere;
}
.drawer__head .compact svg {
  display: none;
}
.drawer__head .icon-btn {
  width: 44px;
  height: 44px;
  flex: none;
}
.drawer__foot {
  bottom: 0;
  border-top: 1px solid var(--color-border);
  justify-content: flex-end;
  flex-wrap: wrap;
  padding-bottom: max(1rem, env(safe-area-inset-bottom));
  margin-top: auto;
}
.drawer__foot .flash {
  flex-basis: 100%;
  color: var(--color-danger);
}
.draft-preview {
  border-radius: 0;
}
.drawer :deep(.field__input) {
  font-size: 1rem;
  min-height: 42px;
}
.drawer :deep(.field__label),
.drawer :deep(.field__hint) {
  font-size: 0.9rem;
}
.drawer .btn {
  min-height: 42px;
}
.faq-pair {
  display: grid;
  gap: 0.8rem;
  border-top: 1px solid var(--color-border);
  padding-top: 0.95rem;
}
.mobile-preview {
  width: 100vw;
  height: 100dvh;
  padding: 0.75rem;
  border-radius: 0;
  background: var(--color-surface-3);
}
.mobile-preview[open] {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
}
.mobile-preview > .btn {
  justify-self: end;
}
.mobile-preview .page-preview {
  padding-inline: 0.25rem;
}
@media (max-width: 1170px) {
  .builder {
    grid-template-columns: minmax(0, 1fr);
  }
  .desktop-preview {
    display: none;
  }
  .page-actions .compact {
    display: inline-flex;
  }
  .structure-head {
    min-height: 2.5rem;
  }
}
@media (max-width: 940px) {
  .drawer {
    width: 100vw;
    height: 100dvh;
    border-radius: 0;
  }
  .editor-grid {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: minmax(0, 1fr) auto;
  }
  .editor-grid:has(.show-preview) {
    grid-template-rows: auto minmax(0, 1fr);
  }
  .drawer__head .compact {
    display: inline-flex;
    font-size: 0.875rem;
    padding: 0.5rem;
  }
  .draft-preview:not(.shown) {
    display: none;
  }
  .drawer__head {
    padding: 0.7rem 0.8rem;
    gap: 0.45rem;
  }
  .drawer__head h2 {
    font-size: 1.05rem;
  }
}
@media (max-width: 390px) {
  .drawer__head .compact {
    width: 44px;
    flex: none;
  }
  .drawer__head .compact svg {
    display: block;
  }
  .drawer__head .compact span {
    display: none;
  }
}
@media (max-width: 600px) {
  .choices {
    grid-template-columns: minmax(0, 1fr);
    gap: 0.6rem;
    padding: 0.7rem;
  }
  .choices button {
    grid-template-columns: auto minmax(0, 1fr);
    padding: 0.8rem;
    column-gap: 0.7rem;
  }
  .choices .art {
    grid-row: span 2;
  }
  .block-row {
    gap: 0.55rem 0.4rem;
    padding: 0.8rem 0.55rem 0.35rem 0.3rem;
  }
  .block-row__main {
    gap: 0.55rem;
  }
  .block-row .art {
    width: 3.15rem;
  }
  .page-actions {
    width: 100%;
  }
  .page-actions .btn {
    flex: 1;
    padding: 0.55rem 0.45rem;
    white-space: nowrap;
  }
  .block-row__summary {
    font-size: 1rem;
  }
  .status-toggle {
    min-width: 4rem;
  }
  .block-row__actions .link-btn {
    min-height: 40px;
  }
}
@media (max-width: 385px) {
  .block-row .art {
    display: none;
  }
  .block-row__main {
    grid-template-columns: minmax(0, 1fr);
  }
  .page-actions .btn svg {
    display: none;
  }
  .page-actions .btn {
    font-size: 0.85rem;
  }
}
.drawer fieldset,
.grid {
  border: 0;
  margin: 0;
  min-width: 0;
  padding: 0;
  display: grid;
  gap: 1rem;
}
.drawer fieldset {
  padding: 1.25rem;
}
.gallery {
  min-width: 0;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
}
.gallery .field__hint {
  font-size: 0.875rem;
}
.gallery__strip {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.gallery__strip button {
  width: 74px;
  min-height: 48px;
  border-radius: var(--radius-sm);
  overflow: hidden;
  border: 1px solid var(--color-border);
}
.gallery__strip img {
  width: 100%;
  height: 48px;
  object-fit: cover;
}
.gallery__strip .gallery__add {
  display: inline-flex;
  gap: 0.35rem;
  align-items: center;
  width: auto;
  padding: 0.5rem;
  border-style: dashed;
  font-size: 0.875rem;
}
.gallery__strip button[aria-pressed='true'] {
  outline: 2px solid var(--color-accent);
  outline-offset: 1px;
}
.gallery__strip button:focus-visible {
  outline-offset: 3px;
}
.gallery :deep(.image-uploader__actions) {
  flex-wrap: wrap;
}
.gallery :deep(.btn) {
  min-height: 44px;
  min-width: 44px;
  padding: 0.5rem;
}
.drawer :deep(.image-uploader__preview) {
  height: 140px;
}
.drawer :deep(.field__input) {
  min-width: 0;
  width: 100%;
}
.drawer :deep(.field) {
  min-width: 0;
}
.field--toggle {
  flex-direction: row;
  align-items: center;
  gap: 0.6rem;
  cursor: pointer;
}
.field--toggle .field__checkbox {
  accent-color: var(--color-accent);
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}
.row {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.repeater {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.repeater__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
  gap: 0.5rem;
  align-items: end;
  border-top: 1px solid var(--color-border);
  padding-top: 0.75rem;
}
.repeater--advantages {
  container: advantages / inline-size;
}
.repeater__row--3 {
  grid-template-columns: minmax(12.5rem, 1fr) minmax(0, 1.25fr) auto;
}
.repeater__row--3 > .field:last-of-type {
  grid-column: 1 / -1;
}
.repeater__row--3 > button {
  grid-column: 3;
  grid-row: 1;
}
.repeater__row > button {
  justify-self: end;
  width: 44px;
  height: 44px;
}
@media (max-width: 600px) {
  .row {
    grid-template-columns: 1fr;
  }
  .repeater__row:not(.repeater__row--3) {
    grid-template-columns: 1fr;
  }
}
@container advantages (max-width: 28rem) {
  .repeater__row--3 {
    grid-template-columns: minmax(0, 1fr) auto;
  }
  .repeater__row--3 > .field {
    grid-column: 1 / -1;
  }
  .repeater__row--3 > button {
    grid-column: 2;
  }
}
</style>
