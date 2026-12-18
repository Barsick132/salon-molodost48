<script setup lang="ts">
/**
 * AdminServicesPage — управление категориями и услугами.
 *
 * Использует /api/admin/services/* (auth required).
 */
import { ref, onMounted, computed, nextTick, watch } from 'vue';
import { Pencil, Plus, Trash2, X } from '@lucide/vue';
import ContentIconField from '@/components/admin/ContentIconField.vue';
import OrderControls from '@/components/admin/OrderControls.vue';
import ContentIcon from '@/components/ui/ContentIcon.vue';
import SwitchTrack from '@/components/ui/SwitchTrack.vue';
import { useTimeout } from '@vueuse/core';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import { useRowDrag } from '@/composables/useRowDrag';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import { Field, Btn, Flash, ImageUploader, NativeSelect } from '@/components/ui';
import { orderedIdsAfterMove, serviceOrderAfterMove } from '@/utils/reorder';

import { countServices, formatPrice, formatDuration } from '@/types/services';

interface Category {
  id: string;
  name: string;
  slug: string;
  icon: string;
  imageUrl?: string;
  description: string;
  order: number;
  isActive: boolean;
  serviceCount: number;
}
interface Service {
  id: string;
  categoryId: string;
  category: { id: string; name: string; slug: string };
  name: string;
  description: string;
  priceFrom: number | null;
  priceTo: number | null;
  durationMinutes: number | null;
  isPopular: boolean;
  isActive: boolean;
  order: number;
}

type Tab = 'services' | 'categories';
const tab = ref<Tab>('services');

const site = useSiteStore();
const dialog = useDialog();

const categories = ref<Category[]>([]);
const services = ref<Service[]>([]);
const catalogRevision = ref<number>();
const draftRevision = ref<number>();
const loading = ref(true);
const error = ref('');
const staleDraft = computed(() => draftRevision.value !== catalogRevision.value || !!error.value);
const filterCategoryId = ref<string>('');
const showInactive = ref(false);
const reordering = ref(false);
const refreshing = ref(false);
const updating = ref(false);
const orderDisabled = computed(
  () => loading.value || refreshing.value || updating.value || reordering.value || !!error.value,
);

// Keep the original revision with each open editor, including after a conflict.
async function writeCatalog(
  path: string,
  method: 'POST' | 'PATCH' | 'DELETE',
  body?: object,
  revision = catalogRevision.value,
) {
  try {
    const result = await api<{ revision?: number }>(path, {
      method,
      body,
      headers: revision === undefined ? undefined : { 'If-Match': String(revision) },
    });
    catalogRevision.value = result.revision;
  } catch (e) {
    if (e instanceof ApiError && e.code === 'conflict') {
      await loadCatalog();
    }
    throw e;
  }
}

function changedFields<T extends object>(draft: T, saved: Partial<T> | undefined) {
  if (!saved) return draft;
  const changes: Partial<T> = {};
  for (const key of Object.keys(draft) as (keyof T)[]) {
    if (draft[key] !== saved[key]) changes[key] = draft[key];
  }
  return changes;
}

const enabled = computed(() => site.settings.pages.servicesEnabled);
const moduleSaving = ref(false);
const moduleError = ref('');
const blockStatus = computed(() => {
  if (!site.settings.pages.homeServicesSectionEnabled) return 'Блок на главной выключен.';
  if (error.value) return 'Блок на главной включён.';
  const activeCategories = new Set(categories.value.filter((c) => c.isActive).map((c) => c.id));
  const hasServices = services.value.some((s) => s.isActive && activeCategories.has(s.categoryId));
  if (!hasServices) return 'Блок на главной скрыт, пока в прайсе нет услуг.';
  return enabled.value
    ? 'Блок на главной включён.'
    : 'Блок на главной появится при включении модуля.';
});

async function switchModule() {
  if (moduleSaving.value || site.error || loading.value) return;
  const servicesPageEnabled = !enabled.value;
  clearSaved();
  moduleSaving.value = true;
  moduleError.value = '';
  try {
    await api('/admin/site/visibility', { method: 'PUT', body: { servicesPageEnabled } });
    site.settings.pages.servicesEnabled = servicesPageEnabled;
  } catch (e) {
    moduleError.value = e instanceof ApiError ? e.message : 'Не удалось изменить видимость прайса';
  } finally {
    moduleSaving.value = false;
  }
}

const sectionDialog = ref<HTMLDialogElement>();
const sectionForm = ref({ subtitle: '', title: '', description: '' });
const sectionSaving = ref(false);
const sectionError = ref('');
const {
  isPending: sectionSaved,
  start: showSaved,
  stop: clearSaved,
} = useTimeout(4000, {
  controls: true,
  immediate: false,
});
const sectionDirty = computed(() => {
  const current = site.settings.servicesSection;
  const draft = sectionForm.value;
  return (
    draft.subtitle !== (current.subtitle ?? '') ||
    draft.title !== (current.title ?? '') ||
    draft.description !== (current.description ?? '')
  );
});

async function editSection() {
  clearSaved();
  moduleError.value = '';
  sectionError.value = '';
  const { subtitle = '', title = '', description = '' } = site.settings.servicesSection;
  sectionForm.value = { subtitle, title, description };
  await nextTick();
  sectionDialog.value?.showModal();
}

async function saveSection() {
  if (!sectionDirty.value || sectionSaving.value || site.error || loading.value) return;
  sectionSaving.value = true;
  sectionError.value = '';
  try {
    const result = await api<{ servicesSection: typeof sectionForm.value }>(
      '/admin/site/services-section',
      { method: 'PUT', body: sectionForm.value },
    );
    site.settings.servicesSection = result.servicesSection;
    sectionDialog.value?.close();
    showSaved();
  } catch (e) {
    sectionError.value = e instanceof ApiError ? e.message : 'Не удалось сохранить настройки';
  } finally {
    sectionSaving.value = false;
  }
}

// ====== Modal (create/edit service) ======
const editingService = ref<Partial<Service> | null>(null);
const editingSaving = ref(false);
const editingError = ref('');

const serviceDialog = ref<HTMLDialogElement>();

async function openCreate() {
  draftRevision.value = catalogRevision.value;
  editingService.value = {
    name: '',
    description: '',
    categoryId: filterCategoryId.value || categories.value[0]?.id || '',
    priceFrom: null,
    priceTo: null,
    durationMinutes: 60,
    isPopular: false,
    isActive: true,
  };
  editingError.value = '';
  await nextTick();
  serviceDialog.value?.showModal();
}
async function openEdit(svc: Service) {
  draftRevision.value = catalogRevision.value;
  editingService.value = { ...svc };
  editingError.value = '';
  await nextTick();
  serviceDialog.value?.showModal();
}
function closeEdit() {
  serviceDialog.value?.close();
  editingService.value = null;
  editingError.value = '';
}

async function saveService() {
  if (!editingService.value || editingSaving.value || staleDraft.value) return;
  editingSaving.value = true;
  editingError.value = '';
  try {
    const body = {
      name: editingService.value.name,
      description: editingService.value.description ?? '',
      priceFrom:
        typeof editingService.value.priceFrom === 'number' ? editingService.value.priceFrom : null,
      priceTo:
        typeof editingService.value.priceTo === 'number' ? editingService.value.priceTo : null,
      durationMinutes:
        typeof editingService.value.durationMinutes === 'number'
          ? editingService.value.durationMinutes
          : null,
      isPopular: !!editingService.value.isPopular,
      isActive: editingService.value.isActive !== false,
      categoryId: editingService.value.categoryId,
    };
    const id = editingService.value.id;
    const saved = id ? services.value.find((row) => row.id === id) : undefined;
    await writeCatalog(
      '/admin/services' + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      changedFields(body, saved),
      draftRevision.value,
    );
    if (filterCategoryId.value) filterCategoryId.value = editingService.value.categoryId ?? '';
    if (!editingService.value.isActive) showInactive.value = true;
    await loadCatalog();
    closeEdit();
  } catch (e) {
    editingError.value = staleDraft.value
      ? 'Каталог изменился. Скопируйте нужные правки и откройте услугу заново.'
      : e instanceof ApiError
        ? e.message
        : 'Не удалось сохранить';
  } finally {
    editingSaving.value = false;
  }
}

async function deleteService(svc: Service) {
  const revision = catalogRevision.value;
  const ok = await dialog.confirmDanger({
    title: 'Удалить услугу?',
    message: `«${svc.name}» будет удалена без возможности восстановления.`,
  });
  if (!ok || orderDisabled.value) return;
  updating.value = true;
  try {
    await writeCatalog(`/admin/services/${svc.id}`, 'DELETE', undefined, revision);
    await loadCatalog();
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось удалить',
      message: e instanceof ApiError ? e.message : 'Неизвестная ошибка',
    });
  } finally {
    updating.value = false;
  }
}

async function toggleActive(item: Service | Category, kind: 'category' | 'service') {
  if (orderDisabled.value) return;
  updating.value = true;
  const isActive = !item.isActive;
  const base = kind === 'category' ? '/admin/services/categories' : '/admin/services';
  try {
    await writeCatalog(`${base}/${item.id}`, 'PATCH', { isActive });
    clearOrder();
    item.isActive = isActive;
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось обновить',
      message: e instanceof ApiError ? e.message : 'Проверьте подключение и повторите попытку.',
    });
  } finally {
    updating.value = false;
  }
}

type CatalogRow = Service | Category;
const groupOf = (row: CatalogRow) => ('categoryId' in row ? row.categoryId : undefined);
const { startDrag, dragOver, endDrag, dropOn, dragClasses } = useRowDrag(
  moveRow,
  (from, to) => groupOf(from) === groupOf(to),
);
const previousOrder = ref<{ orderedIds: string[]; categoryId?: string }>();
const {
  isPending: orderSaved,
  start: showOrderSaved,
  stop: hideOrderSaved,
} = useTimeout(4000, {
  controls: true,
  immediate: false,
});

function clearOrder() {
  previousOrder.value = undefined;
  hideOrderSaved();
  endDrag();
}
watch([tab, filterCategoryId, showInactive], clearOrder);

function moveRow(row: CatalogRow, destination: -1 | 1 | string) {
  const ids =
    'categoryId' in row
      ? serviceOrderAfterMove(services.value, row, destination, showInactive.value)
      : orderedIdsAfterMove(categories.value, row.id, destination);
  if (ids) void saveOrder(ids, groupOf(row));
}

// The API expects complete lists, even when the table hides some services.
async function saveOrder(orderedIds: string[], categoryId?: string, undo = false) {
  if (orderDisabled.value) return;
  const path = categoryId ? '/admin/services/reorder' : '/admin/services/categories/reorder';
  const rows = categoryId
    ? services.value.filter((s) => s.categoryId === categoryId)
    : categories.value;
  const before = rows.map((row) => row.id);
  reordering.value = true;
  hideOrderSaved();
  try {
    await writeCatalog(path, 'POST', categoryId ? { categoryId, orderedIds } : { orderedIds });
    await loadCatalog();
    if (!error.value) {
      previousOrder.value = undo ? undefined : { orderedIds: before, categoryId };
      showOrderSaved();
    }
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось изменить порядок',
      message: e instanceof ApiError ? e.message : 'Проверьте подключение и повторите попытку.',
    });
  } finally {
    reordering.value = false;
  }
}

// ====== Categories ======
type CategoryDraft = Pick<
  Category,
  'name' | 'slug' | 'icon' | 'imageUrl' | 'description' | 'isActive'
>;
const categoryDialog = ref<HTMLDialogElement>();
const categoryForm = ref<CategoryDraft>();
const categoryId = ref('');
const categorySaving = ref(false);
const uploading = ref(false);
const categoryError = ref('');

async function openCategory(cat?: Category) {
  draftRevision.value = catalogRevision.value;
  categoryError.value = '';
  categoryId.value = cat?.id ?? '';
  categoryForm.value = {
    name: cat?.name ?? '',
    slug: cat?.slug ?? '',
    icon: cat?.icon ?? '',
    imageUrl: cat?.imageUrl ?? '',
    description: cat?.description ?? '',
    isActive: cat?.isActive ?? true,
  };
  await nextTick();
  categoryDialog.value?.showModal();
}

async function uploadCategoryPhoto(file: File) {
  const draft = categoryForm.value;
  if (!draft || uploading.value) return;
  categoryError.value = '';
  uploading.value = true;
  try {
    const body = new FormData();
    body.append('file', file);
    const result = await api<{ url: string }>('/admin/media', { method: 'POST', body });
    draft.imageUrl = result.url;
  } catch (e) {
    categoryError.value = e instanceof ApiError ? e.message : 'Не удалось загрузить изображение';
  } finally {
    uploading.value = false;
  }
}

async function saveCategory() {
  if (categorySaving.value || uploading.value || !categoryForm.value || staleDraft.value) return;
  categorySaving.value = true;
  categoryError.value = '';
  try {
    const id = categoryId.value;
    const saved = id ? categories.value.find((row) => row.id === id) : undefined;
    await writeCatalog(
      '/admin/services/categories' + (id ? '/' + id : ''),
      id ? 'PATCH' : 'POST',
      changedFields(categoryForm.value, saved),
      draftRevision.value,
    );
    await loadCatalog();
    categoryDialog.value?.close();
  } catch (e) {
    categoryError.value = staleDraft.value
      ? 'Каталог изменился. Скопируйте нужные правки и откройте категорию заново.'
      : e instanceof ApiError
        ? e.message
        : 'Не удалось сохранить категорию';
  } finally {
    categorySaving.value = false;
  }
}

async function deleteCategory(cat: Category) {
  const revision = catalogRevision.value;
  const message =
    cat.serviceCount > 0
      ? `Удалить категорию «${cat.name}» и ${countServices(cat.serviceCount)} в ней?`
      : `Удалить категорию «${cat.name}»?`;
  const ok = await dialog.confirmDanger({
    title: 'Удалить категорию?',
    message,
  });
  if (!ok || orderDisabled.value) return;
  updating.value = true;
  try {
    await writeCatalog(`/admin/services/categories/${cat.id}`, 'DELETE', undefined, revision);
    await loadCatalog();
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось удалить',
      message: e instanceof ApiError ? e.message : 'Неизвестная ошибка',
    });
  } finally {
    updating.value = false;
  }
}

// Keep rows and category counts from the same refresh. Local filtering never
// drops inactive IDs from a reorder request or races a slower filter request.
let lastLoad = 0;
async function loadCatalog() {
  clearOrder();
  const request = ++lastLoad;
  refreshing.value = true;
  try {
    const list = await api<{ categories?: Category[]; services: Service[]; revision?: number }>(
      '/admin/services',
      { query: { includeInactive: true, includeCategories: true } },
    );
    // The standalone API predates the combined Sites snapshot.
    const groups =
      list.categories ??
      (await api<{ categories: Category[] }>('/admin/services/categories')).categories;
    if (request !== lastLoad) return;
    catalogRevision.value = list.revision;
    categories.value = groups;
    services.value = list.services;
    if (!groups.some((cat) => cat.id === filterCategoryId.value)) {
      filterCategoryId.value = '';
    }
    error.value = '';
  } catch (e) {
    if (request === lastLoad) {
      error.value = e instanceof ApiError ? e.message : 'Не удалось загрузить каталог';
    }
  } finally {
    if (request === lastLoad) refreshing.value = false;
  }
}

onMounted(async () => {
  await Promise.all([site.fetch(), loadCatalog()]);
  loading.value = false;
});

// ====== Computed ======
const filteredServices = computed(() =>
  services.value.filter(
    (svc) =>
      (!filterCategoryId.value || svc.categoryId === filterCategoryId.value) &&
      (showInactive.value || svc.isActive),
  ),
);
</script>

<template>
  <div class="admin-services">
    <ModuleHeader
      v-if="!loading && !site.error"
      label="Каталог"
      title="Услуги и цены"
      :enabled="enabled"
      :busy="moduleSaving || sectionSaving"
      @configure="editSection"
      @toggle="switchModule"
    >
      <template #status>
        {{ enabled ? 'Прайс доступен в меню сайта' : 'Прайс и ссылка в меню скрыты' }}
      </template>
      {{ blockStatus }}
      <template #links>
        <RouterLink v-if="enabled" class="btn" to="/services" target="_blank">
          Открыть прайс
        </RouterLink>
        <RouterLink class="btn" to="/admin/blocks?focus=catalogue">Блок на главной</RouterLink>
      </template>
    </ModuleHeader>
    <header v-else class="page-head"><h1>Услуги и цены</h1></header>
    <p v-if="site.error" class="alert alert--error" role="alert">
      Не удалось получить настройки модуля. Обновите страницу, чтобы попробовать снова.
    </p>
    <p v-if="moduleError" class="alert alert--error" role="alert">{{ moduleError }}</p>
    <Flash v-if="sectionSaved" type="ok">Настройки модуля сохранены</Flash>

    <dialog
      ref="sectionDialog"
      class="modal"
      data-test="services-section-card"
      aria-labelledby="section-title"
      @cancel="sectionSaving && $event.preventDefault()"
    >
      <form class="modal__body" @submit.prevent="saveSection">
        <h2 id="section-title">Настройки модуля</h2>
        <p class="page-sub">
          Заголовок появится на странице прайса и на главной. Подзаголовок и описание видны только
          на главной.
        </p>
        <Field label="Подзаголовок (над заголовком)">
          <input
            v-model="sectionForm.subtitle"
            class="field__input"
            maxlength="200"
            :disabled="sectionSaving"
          />
        </Field>
        <Field label="Заголовок">
          <input
            v-model="sectionForm.title"
            class="field__input"
            maxlength="200"
            autofocus
            :disabled="sectionSaving"
          />
        </Field>
        <Field label="Описание">
          <textarea
            v-model="sectionForm.description"
            class="field__input"
            rows="3"
            maxlength="800"
            :disabled="sectionSaving"
          />
        </Field>
        <p v-if="sectionError" class="alert alert--error" role="alert">{{ sectionError }}</p>
        <footer class="modal__foot">
          <Btn :disabled="sectionSaving" @click="sectionDialog?.close()">Отмена</Btn>
          <Btn variant="primary" type="submit" :loading="sectionSaving" :disabled="!sectionDirty">
            {{ sectionSaving ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </footer>
      </form>
    </dialog>

    <div v-if="!loading" class="catalog-head">
      <div class="tab-switch">
        <button
          :class="['tab-btn', { 'tab-btn--active': tab === 'services' }]"
          :disabled="reordering"
          :aria-pressed="tab === 'services'"
          @click="tab = 'services'"
        >
          Услуги
        </button>
        <button
          :class="['tab-btn', { 'tab-btn--active': tab === 'categories' }]"
          :disabled="reordering"
          :aria-pressed="tab === 'categories'"
          @click="tab = 'categories'"
        >
          Категории
        </button>
      </div>
      <button
        v-if="previousOrder"
        class="link-btn"
        :disabled="orderDisabled"
        @click="saveOrder(previousOrder.orderedIds, previousOrder.categoryId, true)"
      >
        Отменить перенос
      </button>
      <p v-else class="page-sub">
        Категорий — {{ categories.length }}, услуг — {{ services.length }}
      </p>
    </div>

    <Flash v-if="orderSaved" type="ok" class="order-flash">
      {{ previousOrder ? 'Порядок сохранён' : 'Порядок восстановлен' }}
    </Flash>
    <div v-if="error" class="alert alert--error">
      {{ error }}
      <button class="btn" :disabled="refreshing" @click="loadCatalog">Повторить</button>
    </div>
    <div v-if="loading" class="alert">Загружаем…</div>

    <!-- ===== SERVICES TAB ===== -->
    <section v-if="!loading && tab === 'services'" class="services-tab">
      <div class="toolbar">
        <div class="filters">
          <label class="filter">
            <span>Категория</span>
            <NativeSelect v-model="filterCategoryId" :disabled="reordering">
              <option value="">Все</option>
              <option v-for="c in categories" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
              </option>
            </NativeSelect>
          </label>
          <label class="filter filter--check">
            <input type="checkbox" v-model="showInactive" :disabled="reordering" />
            <span>Показывать неактивные</span>
          </label>
        </div>
        <button
          v-if="categories.length"
          class="btn btn--primary"
          :disabled="orderDisabled"
          @click="openCreate"
        >
          <Plus :size="18" aria-hidden="true" /> Добавить услугу
        </button>
      </div>

      <div v-if="filteredServices.length === 0" class="empty">
        <p v-if="!categories.length">Сначала создайте категорию для услуг.</p>
        <p v-else>По выбранным фильтрам услуг нет.</p>
      </div>

      <table v-else class="data-table">
        <thead>
          <tr>
            <th class="col-order" aria-label="Порядок">#</th>
            <th class="col-name">Название</th>
            <th class="col-cat">Категория</th>
            <th class="col-duration">Время</th>
            <th class="col-price">Цена</th>
            <th class="col-status">Статус</th>
            <th class="col-actions">Действия</th>
          </tr>
        </thead>
        <tbody>
          <tr
            v-for="(svc, idx) in filteredServices"
            :key="svc.id"
            class="data-row"
            :class="[dragClasses(svc), { 'data-row--inactive': !svc.isActive }]"
            @dragover="dragOver($event, svc)"
            @drop.prevent="dropOn(svc)"
          >
            <td class="col-order">
              <OrderControls
                handle-title="Перетащить услугу внутри категории"
                :name="svc.name"
                :disabled="orderDisabled"
                :first="filteredServices[idx - 1]?.categoryId !== svc.categoryId"
                :last="filteredServices[idx + 1]?.categoryId !== svc.categoryId"
                @move="moveRow(svc, $event)"
                @dragstart="startDrag($event, svc)"
                @dragend="endDrag"
              />
            </td>
            <td class="col-name">
              <div class="svc-name">
                {{ svc.name }}
                <span v-if="svc.isPopular" class="badge">популярная</span>
              </div>
              <div v-if="svc.description" class="svc-desc">{{ svc.description }}</div>
            </td>
            <td class="col-cat">{{ svc.category.name }}</td>
            <td class="col-duration">{{ formatDuration(svc) || '—' }}</td>
            <td class="col-price">{{ formatPrice(svc) }}</td>
            <td class="col-status">
              <button
                class="status-toggle"
                role="switch"
                :aria-label="'Активность услуги «' + svc.name + '»'"
                :disabled="orderDisabled"
                :aria-checked="svc.isActive"
                @click="toggleActive(svc, 'service')"
                :title="svc.isActive ? 'Деактивировать' : 'Активировать'"
              >
                <SwitchTrack :checked="svc.isActive" />
              </button>
            </td>
            <td class="col-actions">
              <button
                class="icon-btn"
                :disabled="orderDisabled"
                @click="openEdit(svc)"
                :aria-label="'Редактировать «' + svc.name + '»'"
                title="Редактировать"
              >
                <Pencil :size="18" aria-hidden="true" />
              </button>
              <button
                class="icon-btn icon-btn--danger"
                :disabled="orderDisabled"
                @click="deleteService(svc)"
                :aria-label="'Удалить «' + svc.name + '»'"
                title="Удалить"
              >
                <Trash2 :size="18" aria-hidden="true" />
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <!-- ===== CATEGORIES TAB ===== -->
    <section v-if="!loading && tab === 'categories'" class="categories-tab">
      <div class="toolbar">
        <p>На сайте видны активные категории хотя бы с одной активной услугой.</p>
        <button class="btn btn--primary" :disabled="orderDisabled" @click="openCategory()">
          <Plus :size="18" aria-hidden="true" /> Добавить категорию
        </button>
      </div>
      <div class="cat-list">
        <article
          v-for="(cat, idx) in categories"
          :key="cat.id"
          class="cat-card"
          :class="[dragClasses(cat), { 'cat-card--inactive': !cat.isActive }]"
          @dragover="dragOver($event, cat)"
          @drop.prevent="dropOn(cat)"
        >
          <OrderControls
            handle-title="Перетащить категорию"
            :name="cat.name"
            :disabled="orderDisabled"
            :first="idx === 0"
            :last="idx === categories.length - 1"
            @move="moveRow(cat, $event)"
            @dragstart="startDrag($event, cat)"
            @dragend="endDrag"
          />
          <div class="cat-card__icon">
            <img v-if="cat.imageUrl" :src="cat.imageUrl" alt="" draggable="false" />
            <ContentIcon v-else-if="cat.icon" :name="cat.icon" />
            <span v-else aria-hidden="true">{{ cat.name[0] }}</span>
          </div>
          <div class="cat-card__main">
            <div class="cat-card__title">
              {{ cat.name }}
              <span class="cat-card__slug">#cat-{{ cat.slug }}</span>
            </div>
            <div class="cat-card__meta">
              <span>{{ countServices(cat.serviceCount) }}</span>
              <span v-if="!cat.isActive" class="badge badge--inactive">скрыта</span>
            </div>
          </div>
          <div class="cat-card__actions">
            <button
              class="status-toggle"
              role="switch"
              :aria-label="'Активность категории «' + cat.name + '»'"
              :disabled="orderDisabled"
              :aria-checked="cat.isActive"
              @click="toggleActive(cat, 'category')"
              :title="cat.isActive ? 'Деактивировать' : 'Активировать'"
            >
              <SwitchTrack :checked="cat.isActive" />
            </button>
            <button
              class="icon-btn"
              :disabled="orderDisabled"
              @click="openCategory(cat)"
              :aria-label="'Редактировать «' + cat.name + '»'"
              title="Редактировать"
            >
              <Pencil :size="18" aria-hidden="true" />
            </button>
            <button
              class="icon-btn icon-btn--danger"
              :disabled="orderDisabled"
              @click="deleteCategory(cat)"
              :aria-label="'Удалить «' + cat.name + '»'"
              title="Удалить"
            >
              <Trash2 :size="18" aria-hidden="true" />
            </button>
          </div>
        </article>
      </div>
    </section>

    <dialog
      ref="categoryDialog"
      class="modal"
      aria-labelledby="category-title"
      @cancel="categorySaving && $event.preventDefault()"
      @close="categoryForm = undefined"
    >
      <form v-if="categoryForm" class="modal__body" @submit.prevent="saveCategory">
        <h2 id="category-title">
          {{ categoryId ? 'Редактировать категорию' : 'Новая категория' }}
        </h2>
        <label class="field">
          <span>Название *</span>
          <input v-model.trim="categoryForm.name" required maxlength="80" autofocus />
        </label>
        <label class="field">
          <span>Адрес категории *</span>
          <input
            v-model.trim="categoryForm.slug"
            required
            pattern="[a-z0-9\-]+"
            maxlength="80"
            placeholder="manikyur"
          />
          <small>Строчные латинские буквы, цифры и дефис.</small>
        </label>
        <ContentIconField v-model="categoryForm.icon" :maxlength="40" />
        <label class="field">
          <span>Описание</span>
          <textarea v-model.trim="categoryForm.description" rows="2" maxlength="400" />
        </label>
        <ImageUploader
          label="Фотография категории"
          :model-value="categoryForm.imageUrl"
          :uploading="uploading || categorySaving"
          @file="uploadCategoryPhoto"
          @clear="categoryForm.imageUrl = ''"
        />
        <label class="form-check">
          <input type="checkbox" v-model="categoryForm.isActive" />
          <span>Активна</span>
        </label>
        <div v-if="categoryError" role="alert" class="alert alert--error">{{ categoryError }}</div>
        <footer class="modal__foot">
          <button
            type="button"
            class="btn"
            :disabled="categorySaving"
            @click="categoryDialog?.close()"
          >
            Отмена
          </button>
          <button
            type="submit"
            class="btn btn--primary"
            :disabled="categorySaving || uploading || staleDraft"
          >
            {{ categorySaving ? 'Сохраняем…' : categoryId ? 'Сохранить' : 'Создать' }}
          </button>
        </footer>
      </form>
    </dialog>

    <dialog
      ref="serviceDialog"
      class="modal"
      aria-labelledby="service-title"
      @cancel="editingSaving && $event.preventDefault()"
      @close="editingService = null"
    >
      <template v-if="editingService">
        <header class="modal__head">
          <h2 id="service-title">
            {{ editingService.id ? 'Редактировать услугу' : 'Новая услуга' }}
          </h2>
          <button
            class="icon-btn"
            :disabled="editingSaving"
            @click="closeEdit"
            aria-label="Закрыть"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </header>

        <form @submit.prevent="saveService" class="modal__body">
          <label class="field">
            <span>Название *</span>
            <input v-model.trim="editingService.name" required autofocus maxlength="160" />
          </label>

          <label class="field">
            <span>Категория *</span>
            <NativeSelect v-model="editingService.categoryId" required>
              <option v-for="c in categories" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
              </option>
            </NativeSelect>
          </label>

          <label class="field">
            <span>Описание</span>
            <textarea v-model="editingService.description" rows="2" maxlength="800" />
          </label>

          <div class="field-row">
            <label class="field">
              <span>Цена от (₽)</span>
              <input type="number" min="0" v-model.number="editingService.priceFrom" />
            </label>
            <label class="field">
              <span>Цена до (₽)</span>
              <input type="number" min="0" v-model.number="editingService.priceTo" />
            </label>
            <label class="field">
              <span>Длительность (мин)</span>
              <input type="number" min="1" v-model.number="editingService.durationMinutes" />
            </label>
          </div>

          <div class="field-row">
            <label class="form-check">
              <input type="checkbox" v-model="editingService.isPopular" />
              <span>Отметить как популярную в прайсе</span>
            </label>
            <label class="form-check">
              <input type="checkbox" v-model="editingService.isActive" />
              <span>Активна</span>
            </label>
          </div>

          <div v-if="editingError" role="alert" class="alert alert--error">{{ editingError }}</div>
          <footer class="modal__foot">
            <button type="button" class="btn" :disabled="editingSaving" @click="closeEdit">
              Отмена
            </button>
            <button type="submit" class="btn btn--primary" :disabled="editingSaving || staleDraft">
              {{ editingSaving ? 'Сохраняем…' : 'Сохранить' }}
            </button>
          </footer>
        </form>
      </template>
    </dialog>
  </div>
</template>

<style scoped>
.module-header,
.flash {
  margin: 0 0 1.3rem;
}
.order-flash {
  position: fixed;
  bottom: 1.25rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 100;
  margin: 0;
  background: var(--color-text-primary);
  color: var(--color-surface-1);
  border: none;
  box-shadow: var(--shadow-lg);
  width: max-content;
  max-width: 90vw;
  pointer-events: none;
}
.catalog-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-bottom: 1rem;
}
.tab-switch {
  display: flex;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.25rem;
}
.tab-btn {
  padding: 0.5rem 1rem;
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  font-weight: 500;
  color: var(--color-text-secondary);
  background: transparent;
}
.tab-btn--active {
  background: var(--color-accent);
  color: var(--on-accent);
}

.alert {
  padding: 0.75rem 1rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  color: var(--color-text-secondary);
  margin-bottom: 1rem;
}
.alert--error {
  border-color: var(--color-danger);
  color: var(--color-danger);
}

/* ===== SERVICES TAB ===== */
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  margin-bottom: 1rem;
  flex-wrap: wrap;
}
.services-tab {
  container-type: inline-size;
}
.services-tab .toolbar,
.filters {
  align-items: flex-end;
}
.filters {
  display: flex;
  gap: 0.5rem 1rem;
  flex-wrap: wrap;
}
.filter {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.filter--check,
.filter :deep(select) {
  min-height: 44px;
}
.filter :deep(select) {
  padding-block: 0.4rem;
}
.filter--check {
  cursor: pointer;
}
.filter--check input {
  width: 1.125rem;
  height: 1.125rem;
  margin: 0;
  accent-color: var(--color-accent);
}

.btn {
  padding: 0.55rem 1.1rem;
  border-radius: var(--radius-sm);
  font-size: 0.875rem;
  font-weight: 600;
  border: 1px solid var(--color-border);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
}
.btn--primary {
  gap: 0.45rem;
  background: var(--color-accent);
  border-color: var(--color-accent);
  color: var(--on-accent);
}
.btn--primary:hover {
  background: var(--color-accent-hover);
  border-color: var(--color-accent-hover);
}
.btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.is-dragging {
  opacity: 0.55;
}
.drop-target {
  background: var(--color-surface-3);
  outline: 1px solid var(--color-accent);
  outline-offset: -1px;
}
.data-table {
  width: 100%;
  border-collapse: collapse;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  overflow: hidden;
}
.data-table th {
  text-align: left;
  padding: 0.75rem 1rem;
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-text-muted);
  border-bottom: 1px solid var(--color-border);
  background: var(--color-surface-2);
}
.data-row td {
  padding: 0.65rem 1rem;
  border-bottom: 1px solid var(--color-border);
  font-size: 0.9rem;
  vertical-align: middle;
}
.data-row:last-child td {
  border-bottom: none;
}
.data-row--inactive .col-name,
.data-row--inactive .col-price {
  color: var(--color-text-muted);
}

.col-order {
  width: 60px;
}
.col-cat {
  color: var(--color-text-secondary);
}
.col-duration {
  color: var(--color-text-secondary);
  white-space: nowrap;
}
.col-price {
  font-weight: 600;
  white-space: nowrap;
}
.data-table .col-status {
  width: 76px;
  text-align: center;
}
.col-actions {
  white-space: nowrap;
  text-align: right;
  width: 108px;
}

.svc-name {
  font-weight: 500;
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
.svc-desc {
  color: var(--color-text-muted);
  font-size: 0.825rem;
  margin-top: 0.2rem;
}

.badge {
  font-size: 0.8rem;
  padding: 0.1rem 0.4rem;
  background: var(--color-accent);
  color: var(--on-accent);
  border-radius: 999px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.badge--inactive {
  background: var(--color-surface-3);
  color: var(--color-text-muted);
}

.status-toggle {
  display: inline-grid;
  place-items: center;
  vertical-align: middle;
  width: 52px;
  height: 44px;
  border-radius: var(--radius-sm);
}
.status-toggle:hover:enabled {
  background: var(--color-surface-2);
}
.status-toggle:disabled {
  cursor: wait;
}
.icon-btn {
  display: inline-grid;
  vertical-align: middle;
  width: 38px;
  height: 44px;
  border-radius: var(--radius-sm);
  border: 1px solid transparent;
  background: transparent;
  color: var(--color-text-secondary);
  font-size: 0.95rem;
}
.icon-btn:hover {
  background: var(--color-surface-2);
  color: var(--color-text-primary);
}
.icon-btn--danger:hover {
  color: var(--color-danger);
  background: rgba(239, 68, 68, 0.1);
}
.icon-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
}

.empty {
  padding: 4rem 2rem;
  text-align: center;
  color: var(--color-text-muted);
}

/* ===== CATEGORIES TAB ===== */
.cat-list {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-bottom: 2rem;
}
.cat-card {
  display: grid;
  grid-template-columns: auto 36px minmax(0, 1fr) auto;
  gap: 0.45rem 0.75rem;
  align-items: center;
  padding: 0.65rem 1rem 0.65rem 0.55rem;
  background-color: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 1rem;
  box-shadow: var(--shadow-sm);
}
.cat-card.drop-target {
  background: var(--color-surface-3);
}
.cat-card--inactive .cat-card__title {
  color: var(--color-text-muted);
}
.cat-card__icon {
  width: 36px;
  height: 36px;
  display: grid;
  place-items: center;
  background: var(--color-surface-3);
  border-radius: var(--radius-sm);
  font-size: 1.2rem;
}
.cat-card__title {
  font-weight: 600;
  font-size: 0.95rem;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.cat-card__slug {
  font-family: ui-monospace, monospace;
  font-size: 0.8rem;
  color: var(--color-text-muted);
  font-weight: 400;
}
.cat-card__meta {
  font-size: 0.825rem;
  color: var(--color-text-muted);
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.2rem;
}
.cat-card__actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.cat-card__actions .status-toggle {
  margin-inline: 0.45rem;
}
.cat-card__icon img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  border-radius: inherit;
}
.cat-card__title {
  flex-wrap: wrap;
  overflow-wrap: anywhere;
}
.cat-card__slug {
  min-width: 0;
}
.form-check {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
  justify-self: start;
  padding-bottom: 0.5rem;
}
.form-check input {
  accent-color: var(--color-accent);
}

/* ===== MODAL ===== */
.modal::backdrop {
  background: rgb(42 12 24 / 45%);
}
.modal {
  margin: auto;
  color: var(--color-text-primary);
  overscroll-behavior: contain;
  width: 100%;
  max-width: 560px;
  max-height: calc(100vh - 32px);
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  overflow: auto;
}
.modal__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 1.25rem 1.5rem;
  border-bottom: 1px solid var(--color-border);
}
.modal__head h2 {
  font-size: 1.125rem;
  font-weight: 600;
}
.modal__body {
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1rem;
}
.modal__foot {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  padding-top: 0.5rem;
  border-top: 1px solid var(--color-border);
  margin-top: 0.5rem;
  padding: 1rem 0 0 0;
}

.field {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.85rem;
  color: var(--color-text-secondary);
}
.field input,
.field textarea {
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  padding: 0.55rem 0.75rem;
  color: var(--color-text-primary);
  font-family: inherit;
  font-size: 0.95rem;
}
.field input:focus,
.field textarea:focus {
  outline: none;
  border-color: var(--color-accent);
}
.field-row {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
}
.field-row > *,
.field > * {
  min-width: 0;
}
.field-row:last-of-type {
  grid-template-columns: 1fr auto;
}
.filters,
.filter {
  min-width: 0;
  max-width: 100%;
}
.svc-name,
.svc-desc,
.col-cat {
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .field-row {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 540px) {
  .toolbar {
    flex-direction: column;
    gap: 0.65rem;
  }
  .filters,
  .toolbar > .btn {
    width: 100%;
  }
  .filter:not(.filter--check) {
    width: 100%;
  }
}
@container (max-width: 30rem) {
  .cat-card {
    grid-template-columns: auto 36px minmax(0, 1fr);
    gap: 0.45rem;
    padding: 0.8rem 0.55rem 0.35rem 0.3rem;
  }
  .cat-card .order-controls {
    grid-row: 1 / 3;
  }
  .cat-card__actions {
    grid-column: 2 / -1;
    justify-content: flex-end;
  }
  .cat-card__actions .status-toggle {
    margin: 0 auto 0 0;
  }
}
@media (max-width: 1160px) {
  .icon-btn {
    width: 44px;
  }
  .filter:not(.filter--check) {
    align-items: stretch;
    flex-direction: column;
  }
  .field-row:last-of-type {
    grid-template-columns: 1fr;
  }
}
@container (max-width: 54rem) {
  .data-table,
  .data-table tbody {
    display: block;
  }
  .data-table thead {
    position: absolute;
    clip-path: inset(50%);
    width: 1px;
    height: 1px;
    overflow: hidden;
  }
  .data-row {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr) auto auto auto;
    grid-template-areas:
      'order name name status actions'
      'order cat cat status actions'
      'order time price status actions';
    border-bottom: 1px solid var(--color-border);
    padding: 0.65rem 1rem 0.65rem 0.55rem;
    align-items: center;
    column-gap: 0.75rem;
  }
  .data-row:last-child {
    border-bottom: none;
  }
  .data-row td {
    display: block;
    width: auto;
    border: none;
    padding: 0;
    min-width: 0;
  }
  .col-order {
    grid-area: order;
  }
  .col-cat {
    grid-area: cat;
  }
  .col-name {
    grid-area: name;
  }
  .col-duration {
    grid-area: time;
    white-space: normal;
  }
  .col-price {
    grid-area: price;
    text-align: right;
    white-space: normal;
    overflow-wrap: anywhere;
  }
  .data-row .col-status {
    grid-area: status;
    width: auto;
  }
  .data-row .col-actions {
    grid-area: actions;
    display: flex;
  }
}
@container (max-width: 32rem) {
  .data-row {
    padding: 0.8rem 0.55rem 0.35rem 0.3rem;
    grid-template-columns: auto minmax(0, 1fr) auto;
    grid-template-areas:
      'order name name'
      'order cat cat'
      'order time price'
      'order status actions';
    gap: 0.45rem;
  }
  .data-row .col-status {
    text-align: left;
  }
}
</style>
