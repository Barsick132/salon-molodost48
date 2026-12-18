<script setup lang="ts">
/**
 * AdminServicesPage — управление категориями и услугами.
 *
 * Layout:
 *   - Tab toggle: Категории | Услуги
 *   - Categories tab: список с inline edit, кнопки reorder, добавление
 *   - Services tab: таблица с фильтром по категории, inline status toggle,
 *     кнопки reorder, modal для create/edit
 *
 * Использует /api/admin/services/* (auth required).
 */
import { ref, onMounted, computed, nextTick } from 'vue';
import { ArrowDown, ArrowUp, Pencil, Plus, Trash2, X } from '@lucide/vue';
import ContentIconField from '@/components/admin/ContentIconField.vue';
import ContentIcon from '@/components/ui/ContentIcon.vue';
import SwitchTrack from '@/components/ui/SwitchTrack.vue';
import { useTimeout } from '@vueuse/core';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import { Field, Btn, Flash, ImageUploader } from '@/components/ui';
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
const loading = ref(true);
const error = ref('');
const filterCategoryId = ref<string>('');
const showInactive = ref(false);
const reordering = ref(false);
const refreshing = ref(false);
const toggling = ref(false);
const orderDisabled = computed(
  () => loading.value || refreshing.value || toggling.value || reordering.value || !!error.value,
);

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
  if (!editingService.value || editingSaving.value) return;
  editingSaving.value = true;
  editingError.value = '';
  try {
    const body: Record<string, unknown> = {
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
    if (editingService.value.id) {
      await api(`/admin/services/${editingService.value.id}`, { method: 'PATCH', body });
    } else {
      await api('/admin/services', { method: 'POST', body });
    }
    if (filterCategoryId.value) filterCategoryId.value = editingService.value.categoryId ?? '';
    if (!editingService.value.isActive) showInactive.value = true;
    await loadCatalog();
    closeEdit();
  } catch (e) {
    editingError.value = e instanceof ApiError ? e.message : 'Не удалось сохранить';
  } finally {
    editingSaving.value = false;
  }
}

async function deleteService(svc: Service) {
  const ok = await dialog.confirmDanger({
    title: 'Удалить услугу?',
    message: `«${svc.name}» будет удалена без возможности восстановления.`,
  });
  if (!ok) return;
  try {
    await api(`/admin/services/${svc.id}`, { method: 'DELETE' });
    await loadCatalog();
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось удалить',
      message: e instanceof ApiError ? e.message : 'Неизвестная ошибка',
    });
  }
}

async function toggleActive(item: Service | Category, kind: 'category' | 'service') {
  if (orderDisabled.value) return;
  toggling.value = true;
  const isActive = !item.isActive;
  const base = kind === 'category' ? '/admin/services/categories' : '/admin/services';
  try {
    await api(`${base}/${item.id}`, { method: 'PATCH', body: { isActive } });
    item.isActive = isActive;
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось обновить',
      message: e instanceof ApiError ? e.message : 'Проверьте подключение и повторите попытку.',
    });
  } finally {
    toggling.value = false;
  }
}

// The API expects complete lists, even when the table hides some services.
async function saveOrder(path: string, orderedIds: string[] | null, categoryId?: string) {
  if (orderDisabled.value || !orderedIds) return;
  reordering.value = true;
  try {
    await api(path, {
      method: 'POST',
      body: categoryId ? { categoryId, orderedIds } : { orderedIds },
    });
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось изменить порядок',
      message: e instanceof ApiError ? e.message : 'Проверьте подключение и повторите попытку.',
    });
  } finally {
    await loadCatalog();
    reordering.value = false;
  }
}

function moveService(svc: Service, direction: -1 | 1) {
  const ids = serviceOrderAfterMove(services.value, svc, direction, showInactive.value);
  return saveOrder('/admin/services/reorder', ids, svc.categoryId);
}

function moveCategory(cat: Category, direction: -1 | 1) {
  const ids = orderedIdsAfterMove(categories.value, cat.id, direction);
  return saveOrder('/admin/services/categories/reorder', ids);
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
  if (categorySaving.value || uploading.value || !categoryForm.value) return;
  categorySaving.value = true;
  categoryError.value = '';
  try {
    const id = categoryId.value;
    await api('/admin/services/categories' + (id ? '/' + id : ''), {
      method: id ? 'PATCH' : 'POST',
      body: categoryForm.value,
    });
    await loadCatalog();
    categoryDialog.value?.close();
  } catch (e) {
    categoryError.value = e instanceof ApiError ? e.message : 'Не удалось сохранить категорию';
  } finally {
    categorySaving.value = false;
  }
}

async function deleteCategory(cat: Category) {
  const message =
    cat.serviceCount > 0
      ? `Удалить категорию «${cat.name}» и ${countServices(cat.serviceCount)} в ней?`
      : `Удалить категорию «${cat.name}»?`;
  const ok = await dialog.confirmDanger({
    title: 'Удалить категорию?',
    message,
  });
  if (!ok) return;
  try {
    await api(`/admin/services/categories/${cat.id}`, { method: 'DELETE' });
    await loadCatalog();
  } catch (e) {
    void dialog.alert({
      title: 'Не удалось удалить',
      message: e instanceof ApiError ? e.message : 'Неизвестная ошибка',
    });
  }
}

// Keep rows and category counts from the same refresh. Local filtering never
// drops inactive IDs from a reorder request or races a slower filter request.
let lastLoad = 0;
async function loadCatalog() {
  const request = ++lastLoad;
  refreshing.value = true;
  try {
    const [groups, list] = await Promise.all([
      api<{ categories: Category[] }>('/admin/services/categories'),
      api<{ services: Service[] }>('/admin/services', { query: { includeInactive: true } }),
    ]);
    if (request !== lastLoad) return;
    categories.value = groups.categories;
    services.value = list.services;
    if (!groups.categories.some((cat) => cat.id === filterCategoryId.value)) {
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
          :aria-pressed="tab === 'services'"
          @click="tab = 'services'"
        >
          Услуги
        </button>
        <button
          :class="['tab-btn', { 'tab-btn--active': tab === 'categories' }]"
          :aria-pressed="tab === 'categories'"
          @click="tab = 'categories'"
        >
          Категории
        </button>
      </div>
      <p class="page-sub">Категорий — {{ categories.length }}, услуг — {{ services.length }}</p>
    </div>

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
            <select v-model="filterCategoryId">
              <option value="">Все</option>
              <option v-for="c in categories" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
              </option>
            </select>
          </label>
          <label class="filter filter--check">
            <input type="checkbox" v-model="showInactive" />
            <span>Показывать неактивные</span>
          </label>
        </div>
        <button v-if="categories.length" class="btn btn--primary" @click="openCreate">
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
            <th class="col-order">#</th>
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
            :class="['data-row', { 'data-row--inactive': !svc.isActive }]"
          >
            <td class="col-order">
              <div class="order-controls">
                <button
                  :disabled="
                    orderDisabled || filteredServices[idx - 1]?.categoryId !== svc.categoryId
                  "
                  @click="moveService(svc, -1)"
                  :aria-label="'Переместить выше «' + svc.name + '»'"
                  title="Выше"
                >
                  <ArrowUp :size="18" aria-hidden="true" />
                </button>
                <button
                  :disabled="
                    orderDisabled || filteredServices[idx + 1]?.categoryId !== svc.categoryId
                  "
                  @click="moveService(svc, 1)"
                  :aria-label="'Переместить ниже «' + svc.name + '»'"
                  title="Ниже"
                >
                  <ArrowDown :size="18" aria-hidden="true" />
                </button>
              </div>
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
                @click="openEdit(svc)"
                :aria-label="'Редактировать «' + svc.name + '»'"
                title="Редактировать"
              >
                <Pencil :size="18" aria-hidden="true" />
              </button>
              <button
                class="icon-btn icon-btn--danger"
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
        <button class="btn btn--primary" @click="openCategory()">
          <Plus :size="18" aria-hidden="true" /> Добавить категорию
        </button>
      </div>
      <div class="cat-list">
        <article
          v-for="(cat, idx) in categories"
          :key="cat.id"
          class="cat-card"
          :class="{ 'cat-card--inactive': !cat.isActive }"
        >
          <div class="cat-card__icon">
            <img v-if="cat.imageUrl" :src="cat.imageUrl" alt="" />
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
              class="icon-btn"
              :disabled="orderDisabled || idx === 0"
              @click="moveCategory(cat, -1)"
              :aria-label="'Переместить выше «' + cat.name + '»'"
              title="Выше"
            >
              <ArrowUp :size="18" aria-hidden="true" />
            </button>
            <button
              class="icon-btn"
              :disabled="orderDisabled || idx === categories.length - 1"
              @click="moveCategory(cat, 1)"
              :aria-label="'Переместить ниже «' + cat.name + '»'"
              title="Ниже"
            >
              <ArrowDown :size="18" aria-hidden="true" />
            </button>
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
              @click="openCategory(cat)"
              :aria-label="'Редактировать «' + cat.name + '»'"
              title="Редактировать"
            >
              <Pencil :size="18" aria-hidden="true" />
            </button>
            <button
              class="icon-btn icon-btn--danger"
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
          <button type="submit" class="btn btn--primary" :disabled="categorySaving || uploading">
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
            <select v-model="editingService.categoryId" required>
              <option v-for="c in categories" :key="c.id" :value="c.id">
                {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
              </option>
            </select>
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
            <button type="submit" class="btn btn--primary" :disabled="editingSaving">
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
.filters {
  display: flex;
  gap: 1rem;
  flex-wrap: wrap;
}
.filter {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.filter select,
.filter input {
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  padding: 0.4rem 0.6rem;
  color: var(--color-text-primary);
  font-family: inherit;
  font-size: 0.875rem;
}
.filter--check {
  gap: 0.4rem;
}
.filter--check input {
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

.order-controls {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.order-controls button {
  display: grid;
  place-items: center;
  width: 30px;
  height: 28px;
  color: var(--color-text-secondary);
  border-radius: var(--radius-sm);
}
.order-controls button:hover:enabled {
  background: var(--color-surface-2);
  color: var(--color-accent);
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
.order-controls button:disabled,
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
  grid-template-columns: 44px minmax(0, 1fr) auto;
  gap: 1rem;
  align-items: center;
  padding: 0.875rem 1rem;
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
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
.field select,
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
.field select:focus,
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
.filter,
.filter select {
  min-width: 0;
  max-width: 100%;
}
.svc-name,
.svc-desc,
.col-cat {
  overflow-wrap: anywhere;
}
@media (max-width: 700px) {
  .data-table {
    font-size: 0.8rem;
  }
  .data-table th,
  .data-row td {
    padding: 0.6rem 0.5rem;
  }
  .col-cat,
  .col-duration {
    display: none;
  }
  .field-row {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 540px) {
  /* On phones the toolbar stacks the filter row above the CTA so the
     "Add" button doesn't get cramped on its own line. */
  .toolbar {
    flex-direction: column;
    align-items: stretch;
    gap: 0.65rem;
  }
  .filters {
    width: 100%;
  }
  .toolbar > .btn {
    width: 100%;
  }
}
@container (max-width: 590px) {
  .cat-card {
    grid-template-columns: 40px minmax(0, 1fr);
  }
  .cat-card__actions {
    grid-column: 1 / -1;
    justify-content: space-between;
    gap: 0;
  }
  .cat-card__actions .status-toggle {
    margin: 0;
  }
}
@media (max-width: 1160px) {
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
    grid-template-columns: minmax(0, 1fr) auto auto;
    grid-template-areas: 'name name name' 'cat cat cat' 'time price price' 'order status actions';
    border-bottom: 1px solid var(--color-border);
    padding: 0.65rem;
    align-items: center;
  }
  .data-row td {
    width: auto;
    display: block;
    border: none;
    padding: 0.3rem;
    min-width: 0;
  }
  .data-row .col-order,
  .data-row .col-actions,
  .data-row .col-status {
    padding-inline: 0;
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
  }
  .col-price {
    grid-area: price;
    text-align: right;
    white-space: normal;
  }
  .data-row .col-status {
    grid-area: status;
    width: auto;
  }
  .data-row .col-actions {
    grid-area: actions;
    display: flex;
  }
  .order-controls {
    flex-direction: row;
  }
  .order-controls button,
  .icon-btn {
    width: 44px;
    height: 44px;
  }
  .col-duration {
    white-space: normal;
  }
  .filter:not(.filter--check) {
    align-items: stretch;
    flex-direction: column;
  }
  .field-row:last-of-type {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 360px) {
  .cat-card {
    padding-inline: 0.65rem;
  }
}
</style>
