<script setup lang="ts">
import { ref, computed, onMounted, onBeforeUnmount, nextTick } from 'vue';
import { MAX_HERO_PHOTOS } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useDialog } from '@/composables/useDialog';
import { useSiteStore } from '@/stores/site';
import {
  useBlocksStore,
  type BlockBase,
  type BlockType,
  type HeroPayload,
  type StatItem,
  type AdvantageItem,
  type CtaStripPayload,
} from '@/stores/blocks';
import { Field, ImageUploader } from '@/components/ui';
import { orderedIdsAfterMove } from '@/utils/reorder';

const store = useBlocksStore();
const site = useSiteStore();
const dialog = useDialog();
const message = ref<{ type: 'ok' | 'error'; text: string } | null>(null);

const editing = ref<null | { kind: 'existing'; block: BlockBase } | { kind: 'new' }>(null);
const formSaving = ref(false);
const formError = ref('');

// Per-type form state. When editing we copy values into these refs.
const newType = ref<BlockType>('hero');
const motion = ref(true);
const heroForm = ref<HeroPayload>(emptyHero());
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

function emptyHero(): HeroPayload {
  return {
    eyebrow: '',
    titleBefore: '',
    titleAccent: '',
    title: '',
    lead: '',
    secondaryCtaLabel: '',
    secondaryCtaHref: '',
    imageUrl: '',
    textAlign: 'center',
    textAlignHorizontal: 'center',
    showScrollCue: true,
    showOverlay: true,
  };
}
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

const iconLabels = {
  tag: 'Ценник',
  shield: 'Защита',
  clock: 'Часы',
  coffee: 'Кофе',
  star: 'Звезда',
  scissors: 'Ножницы',
  sparkles: 'Сияние',
};

const sortedBlocks = computed(() => [...store.blocks].sort((a, b) => a.order - b.order));

const TYPE_LABEL: Record<BlockType, string> = {
  hero: 'Обложка',
  stats: 'Статистика',
  advantages: 'Преимущества',
  'cta-strip': 'Запись',
};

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

async function moveBlock(block: BlockBase, direction: -1 | 1) {
  if (busy.value || store.error) return;
  const orderedIds = orderedIdsAfterMove(sortedBlocks.value, block.id, direction);
  if (!orderedIds) return;

  changing.value = true;
  try {
    await api('/admin/blocks/reorder', { method: 'POST', body: { orderedIds } });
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
    await api(`/admin/blocks/${b.id}`, { method: 'PATCH', body: { enabled: !b.enabled } });
    b.enabled = !b.enabled;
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
    await api(`/admin/blocks/${b.id}`, { method: 'DELETE' });
    await refreshBlocks();
    flash('ok', 'Блок удалён');
  } catch (e) {
    flash('error', e instanceof ApiError ? e.message : 'Не удалось обновить блоки');
  } finally {
    changing.value = false;
  }
}

function openEdit(b: BlockBase) {
  editing.value = { kind: 'existing', block: b };
  formError.value = '';
  populateForm(b);
  openDrawer();
}
function openCreate() {
  editing.value = { kind: 'new' };
  formError.value = '';
  newType.value = 'hero';
  motion.value = true;
  photoIndex.value = 0;
  heroPhotos.value = [];
  heroForm.value = emptyHero();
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
  if (b.type === 'hero') {
    photoIndex.value = 0;
    heroPhotos.value = b.payload.imageUrl ? [b.payload.imageUrl, ...(b.payload.slides ?? [])] : [];
    heroForm.value = { ...emptyHero(), ...b.payload };
    // Old blocks may only have a single heading. Edit it in place, without truncation.
    if (b.payload.titleBefore || b.payload.titleAccent) {
      heroForm.value.title = '';
    } else if (b.payload.title?.length <= 120) {
      heroForm.value.titleBefore = b.payload.title;
      heroForm.value.title = '';
    }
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
  formSaving.value = true;
  formError.value = '';
  try {
    const payload = { ...buildPayload(type), motion: motion.value };
    if (editing.value.kind === 'existing') {
      const b = editing.value.block;
      await api(`/admin/blocks/${b.id}`, { method: 'PATCH', body: { payload } });
      flash('ok', 'Блок сохранён');
    } else {
      await api('/admin/blocks', {
        method: 'POST',
        body: {
          type: newType.value,
          enabled: true,
          order: (sortedBlocks.value.at(-1)?.order ?? -1) + 1,
          payload,
        },
      });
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
    await api('/admin/blocks/reset-defaults', { method: 'POST' });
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
  if (b.type === 'hero')
    return (
      [b.payload.titleBefore, b.payload.titleAccent].filter(Boolean).join(' ') ||
      b.payload.title ||
      site.settings.brand.name
    );
  if (b.type === 'stats') return b.payload.items.map((s) => s.value + ' ' + s.label).join(' · ');
  if (b.type === 'advantages')
    return b.payload.title || b.payload.items.map((a) => a.title).join(' · ');
  if (b.type === 'cta-strip') return b.payload.title;
  return '';
};

onMounted(refreshBlocks);
</script>

<template>
  <div class="admin-blocks">
    <header class="page-head">
      <div>
        <h1>Блоки главной страницы</h1>
        <p class="page-sub">
          Меняйте порядок блоков, тексты и обложку. Услуги настраиваются в разделе «Услуги и цены».
        </p>
      </div>
      <div class="page-actions">
        <button class="btn btn--primary" :disabled="busy || !!store.error" @click="openCreate">
          Добавить блок
        </button>
        <button class="btn" :disabled="busy || !!store.error" @click="resetDefaults">
          Восстановить исходные блоки
        </button>
      </div>
    </header>

    <div v-if="message" role="status" :class="['flash', `flash--${message.type}`]">
      {{ message.text }}
    </div>

    <div v-if="store.loading" class="alert">Загружаем…</div>
    <div v-else-if="store.error" class="alert">
      {{ store.error }}
      <button class="btn" @click="refreshBlocks">Повторить</button>
    </div>
    <div v-else-if="!sortedBlocks.length" class="alert">
      Добавьте первый блок или восстановите исходные блоки.
    </div>

    <ul v-else class="block-list">
      <li
        v-for="(b, idx) in sortedBlocks"
        :key="b.id"
        class="block-row"
        :class="{ 'block-row--off': !b.enabled }"
      >
        <div class="block-row__order">
          <button
            :disabled="busy || idx === 0"
            @click="moveBlock(b, -1)"
            title="Выше"
            aria-label="Переместить выше"
          >
            ↑
          </button>
          <button
            :disabled="busy || idx === sortedBlocks.length - 1"
            @click="moveBlock(b, 1)"
            title="Ниже"
            aria-label="Переместить ниже"
          >
            ↓
          </button>
        </div>
        <div class="block-row__main">
          <div class="block-row__title">
            <span :class="['tag', `tag--${b.type}`]">{{ TYPE_LABEL[b.type] }}</span>
            <span class="block-row__summary">{{ summary(b) }}</span>
          </div>
        </div>
        <div class="block-row__actions">
          <button
            :class="['status-toggle', b.enabled ? 'status-toggle--on' : 'status-toggle--off']"
            :disabled="busy"
            :aria-pressed="b.enabled"
            @click="toggleEnabled(b)"
            :title="b.enabled ? 'Скрыть' : 'Показать'"
          >
            {{ b.enabled ? 'На сайте' : 'Скрыт' }}
          </button>
          <button class="btn btn--ghost" :disabled="busy" @click="openEdit(b)">Изменить</button>
          <button
            class="icon-btn icon-btn--danger"
            :disabled="busy"
            aria-label="Удалить блок"
            @click="deleteBlock(b)"
            title="Удалить"
          >
            ✕
          </button>
        </div>
      </li>
    </ul>

    <!-- ============ EDIT DRAWER ============ -->
    <Teleport to="body">
      <dialog
        v-if="editing"
        ref="drawer"
        class="drawer"
        aria-labelledby="block-title"
        @cancel.prevent="closeEdit"
      >
        <header class="drawer__head">
          <h2 id="block-title">
            {{ editing.kind === 'new' ? 'Новый блок' : 'Редактировать блок' }}
          </h2>
          <button class="icon-btn" :disabled="busy" @click="closeEdit" aria-label="Закрыть">
            ✕
          </button>
        </header>

        <form class="drawer__body" @submit.prevent="save" @input="formError = ''">
          <fieldset :disabled="formSaving || heroImageUploading">
            <!-- New block type picker -->
            <label v-if="editing.kind === 'new'" class="field">
              <span class="field__label">Тип блока</span>
              <select v-model="newType" class="field__input">
                <option v-for="(label, key) in TYPE_LABEL" :key="key" :value="key">
                  {{ label }}
                </option>
              </select>
            </label>

            <label class="field field--toggle">
              <input v-model="motion" type="checkbox" class="field__checkbox" />
              <span class="field__label">Анимация блока</span>
            </label>

            <!-- HERO -->
            <template
              v-if="(editing.kind === 'existing' ? editing.block.type : newType) === 'hero'"
            >
              <section class="gallery" aria-label="Фотографии обложки">
                <p class="field__hint">
                  Загрузите до {{ MAX_HERO_PHOTOS }} широких фото. Первое станет обложкой, остальные
                  можно будет листать на сайте.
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
                    Добавить фото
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
                      ←
                    </button>
                    <button
                      type="button"
                      class="btn"
                      :disabled="photoIndex === heroPhotos.length - 1"
                      aria-label="Переместить фото вправо"
                      title="Переместить фото вправо"
                      @click="movePhoto(1)"
                    >
                      →
                    </button>
                  </template>
                </ImageUploader>
                <p v-if="!heroPhotos[0] && heroPhotos.length > 1" class="field__hint" role="status">
                  Сохранение без обложки уберёт все фото из блока. Загрузите новое первое фото,
                  чтобы оставить остальные.
                </p>
              </section>

              <div class="row">
                <label class="field">
                  <span class="field__label">Расположение по вертикали</span>
                  <select v-model="heroForm.textAlign" class="field__input">
                    <option value="top">Сверху</option>
                    <option value="center">По центру</option>
                    <option value="bottom">Снизу</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label">Расположение по горизонтали</span>
                  <select v-model="heroForm.textAlignHorizontal" class="field__input">
                    <option value="left">Слева</option>
                    <option value="center">По центру</option>
                    <option value="right">Справа</option>
                  </select>
                </label>
                <label class="field">
                  <span class="field__label">Прокрутка вниз</span>
                  <select v-model="heroForm.showScrollCue" class="field__input">
                    <option :value="true">Показывать</option>
                    <option :value="false">Скрыть</option>
                  </select>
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

              <p class="field__hint">
                Если заголовок пуст, на обложке появится название из настроек бренда «{{
                  site.settings.brand.name
                }}».
              </p>
              <label
                v-if="heroForm.title && !heroForm.titleBefore && !heroForm.titleAccent"
                class="field"
              >
                <span class="field__label">Заголовок</span>
                <input v-model.trim="heroForm.title" maxlength="300" class="field__input" />
              </label>
              <div v-else class="row">
                <label class="field">
                  <span class="field__label">Начало заголовка</span>
                  <input v-model.trim="heroForm.titleBefore" maxlength="120" class="field__input" />
                </label>
                <label class="field">
                  <span class="field__label">Продолжение заголовка</span>
                  <input v-model.trim="heroForm.titleAccent" maxlength="120" class="field__input" />
                </label>
              </div>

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
                Основная кнопка записи задаётся в настройках. Для дополнительной кнопки укажите оба
                поля.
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
            <template
              v-else-if="(editing.kind === 'existing' ? editing.block.type : newType) === 'stats'"
            >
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
                    ✕
                  </button>
                </div>
                <button
                  type="button"
                  class="link-btn"
                  :disabled="statsForm.length >= 8"
                  @click="addStatRow"
                >
                  Добавить показатель
                </button>
              </div>
            </template>

            <!-- ADVANTAGES -->
            <template
              v-else-if="
                (editing.kind === 'existing' ? editing.block.type : newType) === 'advantages'
              "
            >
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
              <p class="field__hint">
                Выберите значок из списка, введите свой символ или оставьте поле пустым.
              </p>
              <datalist id="advantage-icons">
                <option v-for="(label, key) in iconLabels" :key="key" :value="key">
                  {{ label }}
                </option>
              </datalist>
              <div class="repeater">
                <div v-for="(a, i) in advForm" :key="i" class="repeater__row repeater__row--3">
                  <Field label="Значок"
                    ><input
                      v-model.trim="a.icon"
                      maxlength="20"
                      class="field__input"
                      list="advantage-icons"
                      placeholder="Выберите"
                  /></Field>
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
                    ✕
                  </button>
                </div>
                <button
                  type="button"
                  class="link-btn"
                  :disabled="advForm.length >= 8"
                  @click="addAdvRow"
                >
                  Добавить преимущество
                </button>
              </div>
            </template>

            <!-- CTA STRIP -->
            <template
              v-else-if="
                (editing.kind === 'existing' ? editing.block.type : newType) === 'cta-strip'
              "
            >
              <label class="field">
                <span class="field__label">Текст над заголовком</span>
                <input v-model.trim="ctaForm.eyebrow" maxlength="80" class="field__input" />
              </label>
              <label class="field">
                <span class="field__label">Заголовок</span>
                <input v-model.trim="ctaForm.title" maxlength="200" required class="field__input" />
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

          <footer class="drawer__foot">
            <div v-if="formError" class="flash flash--error" role="alert">{{ formError }}</div>
            <button type="button" class="btn" :disabled="busy" @click="closeEdit">Отмена</button>
            <button type="submit" class="btn btn--primary" :disabled="busy">
              {{ formSaving ? 'Сохраняем…' : 'Сохранить' }}
            </button>
          </footer>
        </form>
      </dialog>
    </Teleport>
  </div>
</template>

<style scoped>
.admin-blocks {
  max-width: 900px;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1.25rem;
  flex-wrap: wrap;
}
.page-head h1 {
  font-family: var(--font-display);
  font-size: 1.75rem;
  font-weight: 600;
  letter-spacing: -0.02em;
  margin-bottom: 0.25rem;
}
.page-sub {
  color: var(--color-text-muted);
  font-size: 0.875rem;
}
.page-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
}

.alert {
  padding: 0.75rem 1rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
}

.block-list {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.block-row {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.block-row--off {
  background: var(--color-surface-2);
}
.block-row__order {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.block-row__order button {
  width: 44px;
  height: 44px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  background: var(--color-surface-2);
  color: var(--color-text-secondary);
}
.block-row__order button:disabled {
  opacity: 0.3;
}
.block-row__title {
  display: flex;
  align-items: center;
  gap: 0.6rem;
  flex-wrap: wrap;
}
.block-row__summary {
  overflow-wrap: anywhere;
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--color-text-primary);
}
.block-row__actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.tag {
  font-size: 0.875rem;
  font-weight: 600;
  color: var(--color-text-secondary);
}
.status-toggle {
  min-height: 44px;
  font-size: 0.875rem;
  border: 1px solid var(--color-border);
  background: var(--color-surface-1);
  padding: 0.5rem 0.75rem;
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
}
.status-toggle--on {
  color: var(--color-accent);
  border-color: currentColor;
}
.drawer::backdrop {
  background: rgb(29 9 21 / 48%);
}
.drawer {
  position: fixed;
  margin: 0 0 0 auto;
  padding: 0;
  border: 0;
  width: min(580px, 100vw);
  height: 100%;
  max-height: 100%;
  max-width: 100%;
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  overflow-y: auto;
  overscroll-behavior: contain;
}
.drawer__head,
.drawer__foot {
  position: sticky;
  z-index: 1;
  display: flex;
  gap: 0.5rem;
  align-items: center;
  padding: 1rem 1.25rem;
  background: var(--color-surface-1);
}
.drawer__head {
  top: 0;
  justify-content: space-between;
  border-bottom: 1px solid var(--color-border);
}
.drawer__head h2 {
  font-size: 1.1rem;
}
.drawer__foot {
  bottom: 0;
  justify-content: flex-end;
  border-top: 1px solid var(--color-border);
  flex-wrap: wrap;
  padding-bottom: max(1rem, env(safe-area-inset-bottom));
}
.drawer__foot .flash {
  margin: 0;
  flex-basis: 100%;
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
  grid-template-columns: 1fr 1fr;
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
.repeater__row--3 {
  grid-template-columns: minmax(0, 1fr) minmax(0, 2fr) auto;
}
.repeater__row--3 .field:last-of-type {
  grid-column: 1 / -1;
}
.repeater__row--3 button {
  grid-column: 3;
  grid-row: 1;
}
.repeater__row button {
  justify-self: end;
}
@media (max-width: 600px) {
  .row {
    grid-template-columns: 1fr;
  }
  .repeater__row,
  .repeater__row--3 {
    grid-template-columns: 1fr;
  }
  .repeater__row--3 button {
    grid-column: auto;
    grid-row: auto;
  }
  .block-row {
    grid-template-columns: auto minmax(0, 1fr);
  }
  .block-row__actions {
    grid-column: 1 / -1;
    flex-wrap: wrap;
    justify-content: flex-end;
  }
}
</style>
