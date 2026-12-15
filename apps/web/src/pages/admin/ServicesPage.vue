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
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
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

// Visibility sub-form: edits the SiteSettings.pages object via
// PUT /api/admin/site/visibility. Three flags:
//   - servicesPageEnabled          master toggle; when off, the page +
//                                  nav link + home section are all hidden
//                                  and the per-surface flags become inert
//   - servicesInNavEnabled         show /services link in the site nav
//   - homeServicesSectionEnabled   show the services preview block on /
//
// When the master toggle is off, the per-surface checkboxes become
// informational only and can't be edited — we force them visually
// disabled and the server treats the master switch as the source of truth.
const visibility = ref({
  servicesPageEnabled: true,
  servicesInNavEnabled: true,
  homeServicesSectionEnabled: true,
});
const visibilityInitial = ref({
  servicesPageEnabled: true,
  servicesInNavEnabled: true,
  homeServicesSectionEnabled: true,
});
const visibilitySaving = ref(false);
const visibilityMessage = ref<{ type: 'ok' | 'error'; text: string } | null>(null);

const visibilityDirty = computed(
  () =>
    visibility.value.servicesPageEnabled !== visibilityInitial.value.servicesPageEnabled ||
    visibility.value.servicesInNavEnabled !== visibilityInitial.value.servicesInNavEnabled ||
    visibility.value.homeServicesSectionEnabled !==
      visibilityInitial.value.homeServicesSectionEnabled,
);

async function saveVisibility() {
  if (visibilitySaving.value || site.error || loading.value) return;
  const saved = { ...visibility.value };
  visibilitySaving.value = true;
  visibilityMessage.value = null;
  try {
    await api('/admin/site/visibility', {
      method: 'PUT',
      body: saved,
    });
    site.settings.pages.servicesEnabled = saved.servicesPageEnabled;
    site.settings.pages.servicesInNavEnabled = saved.servicesInNavEnabled;
    site.settings.pages.homeServicesSectionEnabled = saved.homeServicesSectionEnabled;
    Object.assign(visibilityInitial.value, saved);
    visibilityMessage.value = { type: 'ok', text: 'Отображение обновлено' };
  } catch (e) {
    visibilityMessage.value = {
      type: 'error',
      text: e instanceof ApiError ? e.message : 'Не удалось сохранить',
    };
  } finally {
    visibilitySaving.value = false;
    setTimeout(() => {
      if (visibilityMessage.value?.text === 'Отображение обновлено') {
        visibilityMessage.value = null;
      }
    }, 5000);
  }
}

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

// ====== Services-section heading copy (the "Услуги" preview on the
// landing page). Pulled from /api/settings on mount, persisted via
// PUT /api/admin/site/services-section. ============================
const sectionForm = ref({
  subtitle: '',
  title: '',
  description: '',
});
const sectionInitial = ref({
  subtitle: '',
  title: '',
  description: '',
});
const sectionSaving = ref(false);
const sectionMessage = ref<{ type: 'ok' | 'error'; text: string } | null>(null);

const sectionDirty = computed(
  () =>
    sectionForm.value.subtitle !== sectionInitial.value.subtitle ||
    sectionForm.value.title !== sectionInitial.value.title ||
    sectionForm.value.description !== sectionInitial.value.description,
);

async function saveSection() {
  if (sectionSaving.value || site.error || loading.value) return;
  sectionSaving.value = true;
  sectionMessage.value = null;
  try {
    const r = await api<{
      servicesSection: { subtitle: string; title: string; description: string };
    }>('/admin/site/services-section', { method: 'PUT', body: sectionForm.value });
    // Mirror into the Pinia store so the public landing page picks
    // up the change without waiting for a full /api/settings refetch.
    site.settings.servicesSection = r.servicesSection;
    Object.assign(sectionInitial.value, r.servicesSection);
    sectionMessage.value = { type: 'ok', text: 'Заголовок блока сохранён' };
  } catch (e) {
    sectionMessage.value = {
      type: 'error',
      text: e instanceof ApiError ? e.message : 'Не удалось сохранить',
    };
  } finally {
    sectionSaving.value = false;
    setTimeout(() => {
      if (sectionMessage.value?.text === 'Заголовок блока сохранён') {
        sectionMessage.value = null;
      }
    }, 5000);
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
  loading.value = true;
  // Seed the visibility card from the public settings store (the same
  // payload the site header reads). If the store is still loading the
  // block fetches /api/settings first.
  if (!site.settings.loaded) {
    try {
      await site.fetch();
    } catch {
      /* keep defaults */
    }
  }
  visibility.value.servicesPageEnabled = site.settings.pages.servicesEnabled;
  visibility.value.servicesInNavEnabled = site.settings.pages.servicesInNavEnabled;
  visibility.value.homeServicesSectionEnabled = site.settings.pages.homeServicesSectionEnabled;
  Object.assign(visibilityInitial.value, visibility.value);

  // Seed the section-heading form from the same /api/settings payload.
  sectionForm.value.subtitle = site.settings.servicesSection.subtitle ?? '';
  sectionForm.value.title = site.settings.servicesSection.title ?? '';
  sectionForm.value.description = site.settings.servicesSection.description ?? '';
  Object.assign(sectionInitial.value, sectionForm.value);

  await loadCatalog();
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
    <header class="page-head">
      <div>
        <h1>Услуги и цены</h1>
        <p class="page-sub">Категорий — {{ categories.length }}, услуг — {{ services.length }}</p>
      </div>
      <div class="tab-switch">
        <button
          :class="['tab-btn', { 'tab-btn--active': tab === 'services' }]"
          @click="tab = 'services'"
        >
          Услуги
        </button>
        <button
          :class="['tab-btn', { 'tab-btn--active': tab === 'categories' }]"
          @click="tab = 'categories'"
        >
          Категории
        </button>
      </div>
    </header>

    <p v-if="site.error" class="alert alert--error" role="alert">
      Не удалось получить настройки. Обновите страницу, чтобы редактировать видимость и заголовки.
    </p>
    <!-- ===== ОТОБРАЖЕНИЕ МОДУЛЯ =====
         Lives next to the data it controls. Master toggle (servicesPageEnabled)
         fully disables the module: nav link, /services page, hero CTA,
         home services section — all hidden. The two per-surface flags
         only matter when the master is on. -->
    <section class="card visibility-card" data-test="visibility-card">
      <header class="card__head">
        <div>
          <h2>Отображение модуля</h2>
          <p>Показывать ли раздел «Услуги и цены» на сайте и где именно</p>
        </div>
        <button
          class="btn btn--primary"
          :disabled="!visibilityDirty || visibilitySaving || loading || !!site.error"
          @click="saveVisibility"
        >
          {{ visibilitySaving ? 'Сохраняем…' : 'Сохранить' }}
        </button>
      </header>
      <p
        v-if="visibilityMessage"
        :class="['alert', `alert--${visibilityMessage.type}`]"
        role="status"
      >
        {{ visibilityMessage.text }}
      </p>

      <div class="vis-grid">
        <label class="toggle-row toggle-row--master">
          <span class="toggle-row__label">
            Страница «Услуги»
            <small>Главный переключатель модуля</small>
          </span>
          <input
            type="checkbox"
            v-model="visibility.servicesPageEnabled"
            data-test="toggle-services-enabled"
          />
        </label>

        <label
          class="toggle-row"
          :class="{ 'toggle-row--disabled': !visibility.servicesPageEnabled }"
        >
          <span class="toggle-row__label">
            «Услуги» в навигации
            <small v-if="!visibility.servicesPageEnabled"
              >Доступно только при включённом модуле</small
            >
            <small v-else>Ссылка «Услуги» в шапке сайта</small>
          </span>
          <input
            type="checkbox"
            v-model="visibility.servicesInNavEnabled"
            :disabled="!visibility.servicesPageEnabled"
            data-test="toggle-services-in-nav"
          />
        </label>

        <label
          class="toggle-row"
          :class="{ 'toggle-row--disabled': !visibility.servicesPageEnabled }"
        >
          <span class="toggle-row__label">
            Секция «Услуги» на главной
            <small v-if="!visibility.servicesPageEnabled"
              >Доступно только при включённом модуле</small
            >
            <small v-else>Превью услуг на главной странице</small>
          </span>
          <input
            type="checkbox"
            v-model="visibility.homeServicesSectionEnabled"
            :disabled="!visibility.servicesPageEnabled"
            data-test="toggle-home-services-section"
          />
        </label>
      </div>

      <p v-if="!visibility.servicesPageEnabled" class="vis-warning" role="note">
        Страница <code>/services</code>, ссылка в меню и раздел на главной скрыты.
      </p>
    </section>

    <!-- ====== Раздел услуг на главной ====== -->
    <section class="card" data-test="services-section-card">
      <header class="card__head">
        <div>
          <h2>Раздел услуг на главной</h2>
          <p>Заголовок также виден на странице прайса. Фотографии и цены берутся из каталога.</p>
        </div>
        <Btn
          variant="primary"
          :loading="sectionSaving"
          :disabled="!sectionDirty || loading || !!site.error"
          @click="saveSection"
        >
          {{ sectionSaving ? 'Сохраняем…' : 'Сохранить' }}
        </Btn>
      </header>
      <Flash v-if="sectionMessage" :type="sectionMessage.type">
        {{ sectionMessage.text }}
      </Flash>

      <div class="grid">
        <Field label="Подзаголовок (над заголовком)">
          <input v-model="sectionForm.subtitle" class="field__input" maxlength="200" />
        </Field>
        <Field label="Заголовок">
          <input v-model="sectionForm.title" class="field__input" maxlength="200" />
        </Field>
        <Field label="Описание" class="field--full">
          <textarea
            v-model="sectionForm.description"
            class="field__input"
            rows="2"
            maxlength="800"
          />
        </Field>
      </div>
    </section>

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
                {{ c.icon }} {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
              </option>
            </select>
          </label>
          <label class="filter filter--check">
            <input type="checkbox" v-model="showInactive" />
            <span>Показывать неактивные</span>
          </label>
        </div>
        <button v-if="categories.length" class="btn btn--primary" @click="openCreate">
          + Добавить услугу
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
                  title="Выше"
                >
                  ↑
                </button>
                <button
                  :disabled="
                    orderDisabled || filteredServices[idx + 1]?.categoryId !== svc.categoryId
                  "
                  @click="moveService(svc, 1)"
                  title="Ниже"
                >
                  ↓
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
                :class="[
                  'status-toggle',
                  svc.isActive ? 'status-toggle--on' : 'status-toggle--off',
                ]"
                :disabled="orderDisabled"
                :aria-pressed="svc.isActive"
                @click="toggleActive(svc, 'service')"
                :title="svc.isActive ? 'Деактивировать' : 'Активировать'"
              >
                {{ svc.isActive ? '●' : '○' }}
              </button>
            </td>
            <td class="col-actions">
              <button class="icon-btn" @click="openEdit(svc)" title="Редактировать">✎</button>
              <button class="icon-btn icon-btn--danger" @click="deleteService(svc)" title="Удалить">
                ✕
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
        <button class="btn btn--primary" @click="openCategory()">+ Добавить категорию</button>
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
            <span v-else>{{ cat.icon || cat.name[0] }}</span>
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
              title="Выше"
            >
              ↑
            </button>
            <button
              class="icon-btn"
              :disabled="orderDisabled || idx === categories.length - 1"
              @click="moveCategory(cat, 1)"
              title="Ниже"
            >
              ↓
            </button>
            <button
              :class="['status-toggle', cat.isActive ? 'status-toggle--on' : 'status-toggle--off']"
              :disabled="orderDisabled"
              :aria-pressed="cat.isActive"
              @click="toggleActive(cat, 'category')"
              :title="cat.isActive ? 'Деактивировать' : 'Активировать'"
            >
              {{ cat.isActive ? '●' : '○' }}
            </button>
            <button class="icon-btn" @click="openCategory(cat)" title="Редактировать">✎</button>
            <button class="icon-btn icon-btn--danger" @click="deleteCategory(cat)" title="Удалить">
              ✕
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
        <label class="field">
          <span>Значок</span>
          <input v-model.trim="categoryForm.icon" maxlength="40" />
        </label>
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
            ✕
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
                {{ c.icon }} {{ c.name }}{{ c.isActive ? '' : ' (скрыта)' }}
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
.admin-services {
  padding: 0;
}

.visibility-card {
  margin-bottom: 1.5rem;
}
.visibility-card .vis-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.6rem;
  /* Vertical padding handled by .card > :not(.card__head) so the
     grid sits the same distance from the head as any other section. */
}
.visibility-card .toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  padding: 0.85rem 1rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-surface-2);
  cursor: pointer;
}
.visibility-card .toggle-row--master {
  border-color: var(--color-accent);
  background: linear-gradient(135deg, rgba(225, 29, 72, 0.08), transparent);
}
.visibility-card .toggle-row__label {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.875rem;
}
.visibility-card .toggle-row__label small {
  color: var(--color-text-muted);
  font-size: 0.825rem;
}
.visibility-card .toggle-row input {
  accent-color: var(--color-accent);
  width: 20px;
  height: 20px;
  flex-shrink: 0;
}
.visibility-card .toggle-row--disabled {
  opacity: 0.45;
  cursor: not-allowed;
}
.visibility-card .toggle-row--disabled input {
  cursor: not-allowed;
}
.visibility-card .vis-warning {
  /* Horizontal padding inherited from .card > :not(.card__head).
     Vertical rhythm comes from the global rules; we only declare
     the warning's own internal padding and rounded corners here. */
  padding: 0.85rem 1rem;
  border-radius: var(--radius-md);
  background: rgba(225, 29, 72, 0.08);
  border: 1px solid rgba(225, 29, 72, 0.3);
  color: var(--color-text-secondary);
  font-size: 0.85rem;
}
.visibility-card .vis-warning code {
  background: var(--color-surface-3);
  padding: 0.05rem 0.35rem;
  border-radius: 4px;
  font-size: 0.85em;
}

.page-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
  margin-bottom: 1.5rem;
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
  padding: 0.875rem 1rem;
  border-bottom: 1px solid var(--color-border);
  font-size: 0.9rem;
  vertical-align: top;
}
.data-row:last-child td {
  border-bottom: none;
}
.data-row--inactive td {
  opacity: 0.5;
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
.col-status {
  width: 40px;
}
.col-actions {
  width: 90px;
  text-align: right;
}

.order-controls {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}
.order-controls button {
  width: 22px;
  height: 22px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  color: var(--color-text-secondary);
  font-size: 0.75rem;
  padding: 0;
  background: var(--color-surface-2);
}
.order-controls button:hover:not(:disabled) {
  border-color: var(--color-accent);
  color: var(--color-accent);
}
.order-controls button:disabled {
  opacity: 0.3;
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
  width: 26px;
  height: 26px;
  border-radius: 50%;
  font-size: 1rem;
  line-height: 1;
  border: 1px solid var(--color-border);
  background: var(--color-surface-2);
}
.status-toggle--on {
  color: var(--color-success);
  border-color: var(--color-success);
}
.status-toggle--off {
  color: var(--color-text-muted);
}

.icon-btn {
  width: 30px;
  height: 30px;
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
.cat-card--inactive {
  opacity: 0.55;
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
.grid {
  display: grid;
  gap: 1rem;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 250px), 1fr));
}
.field--full {
  grid-column: 1 / -1;
}
.admin-services > .card {
  margin-bottom: 1.5rem;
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
@media (max-width: 700px) {
  .visibility-card .vis-grid {
    grid-template-columns: 1fr;
    padding: 1rem;
  }
  .visibility-card .toggle-row {
    padding: 0.75rem 0.85rem;
  }
  .visibility-card .toggle-row__label {
    font-size: 0.85rem;
  }
  .visibility-card .toggle-row__label small {
    font-size: 0.825rem;
  }
  .visibility-card .vis-warning {
    margin: 0.5rem 1rem 1.25rem;
  }
}
@media (max-width: 1160px) {
  .cat-card {
    grid-template-columns: 40px minmax(0, 1fr);
  }
  .cat-card__actions {
    grid-column: 1 / -1;
    justify-content: space-between;
  }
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
  .col-status {
    grid-area: status;
  }
  .data-row .col-actions {
    grid-area: actions;
    display: flex;
  }
  .order-controls {
    flex-direction: row;
  }
  .order-controls button,
  .icon-btn,
  .status-toggle {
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
  .order-controls button,
  .icon-btn,
  .status-toggle {
    width: 38px;
    height: 44px;
  }
}
</style>
