<script setup lang="ts">
import { computed, onMounted, ref, nextTick } from 'vue';
import {
  GalleryOptions,
  galleryFormats,
  MAX_GALLERY_ITEMS,
  PHOTO_MB,
  VIDEO_MB,
  type Gallery,
  type Work,
} from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { emptyGallery, isVideo, workUrl } from '@/utils/gallery';
import { thumbnail } from '@/utils/thumbnail';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import type { ServiceCategorySummary } from '@/types/services';
import type { BlockBase } from '@/stores/blocks';
import { Field } from '@/components/ui';
import WorkThumb from '@/components/public/WorkThumb.vue';

type AdminGallery = Gallery & { revision: number };
const site = useSiteStore();
const confirm = useDialog();
const data = ref<AdminGallery>({ ...emptyGallery(), revision: 0 });
const loading = ref(true);
const failed = ref(false);
const busy = ref(false);
const progress = ref('');
const error = ref('');
const notice = ref('');
const settings = ref(GalleryOptions.parse({}));
const categories = ref<ServiceCategorySummary[]>([]);
const slots = ref<BlockBase[]>([]);
const modal = ref<HTMLDialogElement>();
const draft = ref<Work>();
const modalError = ref('');
const fileInput = ref<HTMLInputElement>();
const dragging = ref(false);
const search = ref('');
const tab = ref('all');
const types = { all: 'Все', published: 'Опубликованы', draft: 'Черновики' };
const published = computed(() => data.value.items.filter((i) => i.published).length);
const filtered = computed(() =>
  data.value.items.filter(
    (i) =>
      (tab.value === 'all' || (tab.value === 'published') === i.published) &&
      (i.title + ' ' + i.description + ' ' + i.alt)
        .toLowerCase()
        .includes(search.value.toLowerCase().trim()),
  ),
);
const blockLink = computed(() => {
  const slot = slots.value.find((b) => b.enabled) ?? slots.value[0];
  return { path: '/admin/blocks', query: slot ? { edit: slot.id } : { add: 'gallery' } };
});
const trouble = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Ошибка соединения. Попробуйте ещё раз.';
function apply(result: AdminGallery) {
  data.value = result;
  const { title, enabled, inNav } = result.options;
  site.galleryTitle = title;
  site.settings.gallery = enabled && published.value ? { title, inNav } : null;
}
async function load() {
  failed.value = false;
  loading.value = true;
  try {
    await site.fetch();
    apply(await api<AdminGallery>('/admin/gallery'));
    const response = await api<{ blocks: BlockBase[] }>('/admin/blocks');
    slots.value = response.blocks.filter((b) => b.type === 'gallery');
    if (site.settings.pages.servicesEnabled) {
      const catalog = await api<{ categories: ServiceCategorySummary[] }>('/services').catch(
        () => null,
      );
      categories.value = catalog?.categories.filter((c) => c.services.length) ?? [];
    }
  } catch {
    failed.value = true;
  } finally {
    loading.value = false;
  }
}
onMounted(load);
function edit(item?: Work) {
  draft.value = item ? { ...item } : undefined;
  settings.value = { ...data.value.options };
  modalError.value = '';
  nextTick(() => modal.value?.showModal());
}
async function update(path: string, method: string, body: unknown, message: string) {
  if (busy.value) return;
  busy.value = true;
  modalError.value = error.value = notice.value = '';
  try {
    apply(
      await api<AdminGallery>('/admin/gallery/' + path, {
        method,
        body,
        headers: { 'If-Match': String(data.value.revision) },
      }),
    );
    notice.value = message;
    modal.value?.close();
  } catch (e) {
    if (modal.value?.open) modalError.value = trouble(e);
    else error.value = trouble(e);
  } finally {
    busy.value = false;
  }
}
function save() {
  if (draft.value) {
    const { id, title, description, alt, categoryId, published, showTitle, showDescription } =
      draft.value;
    return update(
      'items/' + id,
      'PATCH',
      { title, description, alt, categoryId, published, showTitle, showDescription },
      'Изменения сохранены',
    );
  }
  return update('options', 'PUT', settings.value, 'Настройки сохранены');
}
async function switchModule() {
  const enabled = !data.value.options.enabled;
  if (
    enabled &&
    published.value &&
    !(await confirm.confirm({
      title: 'Включить галерею?',
      message:
        'Опубликованные работы станут доступны посетителям. Включённые блоки появятся на главной.',
      confirmLabel: 'Включить',
    }))
  )
    return;
  await update(
    'options',
    'PUT',
    { ...data.value.options, enabled },
    enabled ? 'Модуль включён' : 'Модуль выключен',
  );
}
async function remove(item: Work) {
  if (
    !(await confirm.confirmDanger({
      title: 'Удалить работу?',
      message:
        'Файл будет удалён из галереи и подборок. Чтобы сохранить его, можно перенести работу в черновики.',
    }))
  )
    return;
  await update('items/' + item.id, 'DELETE', undefined, 'Работа удалена');
}
function publish(item: Work) {
  return update(
    'items/' + item.id,
    'PATCH',
    { published: !item.published },
    item.published
      ? 'Работа перемещена в черновики'
      : data.value.options.enabled
        ? 'Работа опубликована'
        : 'Работа появится на сайте после включения модуля',
  );
}
async function upload(files?: FileList | null) {
  dragging.value = false;
  if (!files?.length || busy.value) return;
  const queue = Array.from(files);
  if (fileInput.value) fileInput.value.value = '';
  busy.value = true;
  error.value = notice.value = search.value = '';
  tab.value = 'all';
  const issues: string[] = [];
  let uploaded: Work | undefined;
  let done = 0;
  for (const [i, file] of queue.entries()) {
    progress.value = 'Загрузка ' + (i + 1) + ' из ' + queue.length;
    if (data.value.items.length >= MAX_GALLERY_ITEMS) {
      issues.push('Достигнут лимит галереи.');
      break;
    }
    if (!Object.hasOwn(galleryFormats, file.type)) {
      issues.push(file.name + ' — неподдерживаемый формат.');
      continue;
    }
    const max = file.type.startsWith('video/') ? VIDEO_MB : PHOTO_MB;
    if (!file.size || file.size > max * 1024 * 1024) {
      issues.push(file.name + ' — выберите непустой файл до ' + max + ' МБ.');
      continue;
    }
    try {
      const response = await api<{ item: Work; revision: number }>('/admin/gallery/upload', {
        method: 'POST',
        body: file,
      });
      uploaded = response.item;
      const cover = await thumbnail(file);
      if (cover) {
        try {
          uploaded = (
            await api<{ item: Work }>('/admin/gallery/files/' + uploaded.id + '/preview', {
              method: 'POST',
              body: cover,
            })
          ).item;
        } catch {
          issues.push(file.name + ' — оригинал загружен без уменьшенной копии.');
        }
      }
      done++;
    } catch (e) {
      issues.push(file.name + ' — ' + trouble(e));
    }
  }
  try {
    apply(await api<AdminGallery>('/admin/gallery'));
    if (done) notice.value = 'Добавлено в черновики — ' + done + '.';
    if (uploaded && queue.length === 1) edit(uploaded);
  } catch {
    issues.push('Обновите страницу, чтобы проверить загрузки.');
  } finally {
    error.value = issues.join('\n');
    busy.value = false;
    progress.value = '';
  }
}
</script>
<template>
  <div class="library">
    <div v-if="loading" role="status">Загружаем галерею…</div>
    <div v-else-if="failed" role="alert">
      Не удалось загрузить галерею. <button class="btn" @click="load">Повторить</button>
    </div>
    <template v-else>
      <header class="page-head">
        <div>
          <p class="label">Фото и видео</p>
          <h1>{{ data.options.title }}</h1>
        </div>
        <div class="actions">
          <button class="btn" @click="edit()" :disabled="busy">Настроить модуль</button>
          <button
            type="button"
            role="switch"
            :aria-checked="data.options.enabled"
            aria-label="Включить модуль"
            class="switch"
            @click="switchModule"
            :disabled="busy"
          >
            <span></span>{{ data.options.enabled ? 'Включён' : 'Выключен' }}
          </button>
        </div>
      </header>
      <div class="module">
        <div>
          <strong>{{
            !data.options.enabled
              ? 'Галерея скрыта от посетителей'
              : !published
                ? 'Галерея пока пуста'
                : 'Галерея доступна на сайте'
          }}</strong>
          <p v-if="!data.options.enabled">
            Загрузите работы, отметьте нужные для публикации и включите модуль. Черновики останутся
            скрытыми.
          </p>
          <p v-else-if="!published">
            Публикация первой работы откроет страницу галереи и включённые подборки.
          </p>
          <p v-else>
            Опубликовано {{ published }} из {{ data.items.length }}.
            {{ data.options.inNav ? 'Ссылка в меню видна.' : 'Ссылка в меню скрыта.' }}
          </p>
        </div>
        <div class="actions">
          <RouterLink
            v-if="data.options.enabled && published"
            class="btn"
            to="/gallery"
            target="_blank"
            >Открыть галерею</RouterLink
          >
          <RouterLink class="btn" :to="blockLink">{{
            slots.length ? 'Блок на главной' : 'Добавить на главную'
          }}</RouterLink>
        </div>
      </div>
      <div v-if="error" role="alert" class="issue">{{ error }}</div>
      <p v-if="notice && !error" role="status" class="notice">{{ notice }}</p>
      <input
        ref="fileInput"
        type="file"
        hidden
        multiple
        :accept="Object.keys(galleryFormats).join(',')"
        @change="upload(fileInput?.files)"
      />
      <button
        type="button"
        class="drop"
        :class="{ dragging }"
        :disabled="busy || data.items.length >= MAX_GALLERY_ITEMS"
        @click="fileInput?.click()"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="upload($event.dataTransfer?.files)"
      >
        <svg
          viewBox="0 0 24 24"
          width="32"
          height="32"
          stroke="currentColor"
          stroke-width="1.5"
          fill="none"
          stroke-linejoin="round"
          stroke-linecap="round"
          aria-hidden="true"
        >
          <path d="M2 5h13v14H2z M2 16l4-4 3 3 2-2 4 4M18 9h5m-2.5-2.5v5" />
          <circle cx="10" cy="9" r="1" />
        </svg>
        <span
          ><strong>{{
            progress ||
            (data.items.length >= MAX_GALLERY_ITEMS
              ? 'Достигнут лимит галереи'
              : 'Загрузить фото и видео')
          }}</strong>
          <small>JPEG, PNG, WebP до {{ PHOTO_MB }} МБ · MP4, WebM до {{ VIDEO_MB }} МБ</small>
        </span>
      </button>
      <p v-if="!data.items.length" class="first">
        Выберите несколько файлов или перетащите их сюда. Новые работы попадут в черновики.
      </p>
      <template v-else>
        <div class="tools">
          <div class="tabs">
            <button
              v-for="(name, id) in types"
              :key="id"
              :aria-pressed="tab === id"
              @click="tab = id"
            >
              {{ name }}
              <span>{{
                id === 'all'
                  ? data.items.length
                  : id === 'draft'
                    ? data.items.length - published
                    : published
              }}</span>
            </button>
          </div>
          <input
            class="field__input"
            type="search"
            v-model="search"
            placeholder="Поиск по подписям"
            aria-label="Поиск по подписям"
          />
        </div>
        <p v-if="!filtered.length">Здесь пока нет работ по выбранным условиям.</p>
        <div class="shelf">
          <article v-for="item in filtered" :key="item.id">
            <button
              class="open"
              type="button"
              @click="edit(item)"
              :disabled="busy"
              :aria-label="'Редактировать ' + (item.title || (isVideo(item) ? 'видео' : 'фото'))"
            >
              <WorkThumb :item="item" admin />
              <span class="badge">{{ item.published ? 'Опубликовано' : 'Черновик' }}</span>
            </button>
            <div class="identity">
              <strong>{{
                item.title || (isVideo(item) ? 'Видео' : 'Фото') + ' без названия'
              }}</strong
              ><small
                >{{ new Date(item.createdAt).toLocaleDateString('ru-RU') }} ·
                {{ (item.size / 1048576).toFixed(1) }} МБ</small
              >
            </div>
            <footer>
              <button class="btn" :disabled="busy" @click="edit(item)">Изменить</button>
              <button
                class="btn"
                :disabled="busy"
                :class="{ 'btn--primary': !item.published }"
                @click="publish(item)"
              >
                {{ item.published ? 'Скрыть' : 'Опубликовать' }}
              </button>
              <button
                class="del"
                aria-label="Удалить работу"
                title="Удалить работу"
                :disabled="busy"
                @click="remove(item)"
              >
                <svg
                  width="18"
                  height="18"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke-width="1.7"
                  stroke-linecap="round"
                >
                  <path d="M3 6h18M9 6V3h6v3M5 6l1 15h12l1-15M10 10v7m4-7v7" />
                </svg>
              </button>
            </footer>
          </article>
        </div>
      </template>
    </template>
    <dialog
      ref="modal"
      aria-labelledby="gallery-edit-title"
      @cancel="busy && $event.preventDefault()"
      @close="draft = undefined"
    >
      <form @submit.prevent="save">
        <header>
          <h2 id="gallery-edit-title">
            {{ draft ? 'Редактировать работу' : 'Настройки галереи' }}
          </h2>
          <button
            type="button"
            aria-label="Закрыть"
            :disabled="busy"
            class="close"
            @click="modal?.close()"
          >
            ×
          </button>
        </header>
        <fieldset :disabled="busy">
          <template v-if="draft">
            <video
              v-if="isVideo(draft)"
              :src="workUrl(draft, true)"
              controls
              playsinline
              preload="metadata"
            ></video>
            <img v-else :src="workUrl(draft, true)" alt="" />
            <label class="line publish"
              ><input type="checkbox" v-model="draft.published" /> Опубликовать работу</label
            >
            <p v-if="!data.options.enabled && draft.published">
              Посетители увидят её после включения модуля.
            </p>
            <Field label="Название работы"
              ><input class="field__input" maxlength="120" v-model="draft.title"
            /></Field>
            <label class="line"
              ><input type="checkbox" v-model="draft.showTitle" /> Показывать название</label
            >
            <Field label="Описание работы">
              <textarea class="field__input" maxlength="600" rows="3" v-model="draft.description" />
            </Field>
            <label class="line"
              ><input type="checkbox" v-model="draft.showDescription" /> Показывать описание</label
            >
            <Field
              label="Текст для экранных дикторов"
              hint="Коротко опишите, что видно на фото или в видео."
              ><input class="field__input" maxlength="200" v-model="draft.alt"
            /></Field>
            <Field v-if="categories.length" label="Ссылка на категорию в прайсе">
              <select class="field__input" v-model="draft.categoryId">
                <option value="">Без ссылки</option>
                <option
                  v-if="draft.categoryId && !categories.some((c) => c.id === draft?.categoryId)"
                  :value="draft.categoryId"
                >
                  Категория недоступна
                </option>
                <option v-for="cat in categories" :key="cat.id" :value="cat.id">
                  {{ cat.name }}
                </option>
              </select>
            </Field>
            <p>Скрытые здесь подписи не появятся ни в одной подборке.</p>
          </template>
          <template v-else>
            <Field
              label="Название модуля"
              hint="Заголовок страницы и название в меню. Для главной можно выбрать другой заголовок."
              ><input v-model.trim="settings.title" maxlength="48" class="field__input" required
            /></Field>
            <Field label="Описание страницы">
              <textarea
                class="field__input"
                v-model="settings.description"
                rows="3"
                maxlength="500"
              />
            </Field>
            <label class="line"
              ><input type="checkbox" v-model="settings.inNav" /> Ссылка в меню сайта</label
            >
            <h3>На странице галереи</h3>
            <label class="line"
              ><input type="checkbox" v-model="settings.showTitles" /> Названия работ</label
            >
            <label class="line"
              ><input type="checkbox" v-model="settings.showDescriptions" /> Описания работ</label
            >
            <p>В блоках на главной подписи настраиваются отдельно.</p>
          </template>
        </fieldset>
        <footer>
          <p v-if="modalError" role="alert" class="issue">{{ modalError }}</p>
          <button class="btn" type="button" @click="modal?.close()" :disabled="busy">Отмена</button>
          <button
            class="btn btn--primary"
            type="submit"
            :disabled="busy || (!draft && !settings.title.trim())"
          >
            Сохранить
          </button>
        </footer>
      </form>
    </dialog>
  </div>
</template>
<style scoped>
.library {
  display: grid;
  gap: 1.3rem;
  grid-template-columns: minmax(0, 1fr);
  overflow-wrap: anywhere;
}
header,
.actions,
.module,
.tools,
.tabs,
footer,
.switch,
.drop,
.line {
  display: flex;
  gap: 0.65rem;
  align-items: center;
  flex-wrap: wrap;
}
header,
.module,
.tools {
  justify-content: space-between;
  gap: 1rem;
}
.page-head {
  margin: 0;
}
.page-head div:first-child {
  min-width: 0;
}
.label {
  font-size: 0.875rem;
  font-weight: 650;
  color: var(--accent);
}
p,
small {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.module,
article,
.drop {
  background: white;
  border: 1px solid var(--color-border);
  border-radius: 1rem;
}
.module {
  padding: 1.15rem 1.35rem;
}
.module p {
  margin-top: 0.3rem;
  max-width: 50ch;
}
.actions .btn,
.switch,
.btn,
.del,
.close {
  min-height: 42px;
}
.switch {
  font-size: 0.93rem;
  font-weight: 650;
  padding: 0 0.4rem;
  flex-wrap: nowrap;
}
.switch span {
  width: 44px;
  height: 26px;
  display: flex;
  padding: 3px;
  background: var(--color-border-strong);
  border-radius: 2rem;
}
.switch span:after {
  content: '';
  background: white;
  border-radius: 100%;
  width: 20px;
  transition: transform 0.2s;
}
.switch[aria-checked='true'] span {
  background: var(--accent);
}
.switch[aria-checked='true'] span:after {
  transform: translateX(18px);
}
.drop {
  position: relative;
  padding: clamp(1.4rem, 3vw, 2.65rem) 1rem;
  gap: 1.2rem;
  justify-content: center;
  border: 1px dashed var(--color-border-strong);
  color: var(--accent);
  font-size: 1.1rem;
}
.drop small {
  display: block;
  margin-top: 0.25rem;
  font-weight: 500;
}
.drop:hover,
.dragging {
  background: var(--color-surface-3);
  border-color: var(--accent);
}
.first {
  text-align: center;
}
.issue,
.notice {
  padding: 0.5rem 0.85rem;
  white-space: pre-line;
  border-radius: 0.5rem;
  font-size: 0.95rem;
  background: var(--color-surface-3);
  color: var(--color-danger);
}
.notice {
  background: #e4f4eb;
  color: var(--color-success);
}
.tabs {
  gap: 0.25rem;
}
.tabs button {
  min-height: 42px;
  padding: 0.55rem 0.85rem;
  font-size: 0.92rem;
  border-radius: 2rem;
  font-weight: 650;
}
.tabs button span {
  margin-left: 0.3rem;
}
.tabs button[aria-pressed='true'] {
  background: var(--color-surface-3);
  color: var(--accent);
}
.shelf {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 17.75rem), 1fr));
  gap: 1.2rem;
}
article {
  overflow: hidden;
  display: flex;
  flex-direction: column;
  min-width: 0;
}
.open {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 5/4;
}
.open .work-thumb {
  position: absolute;
  inset: 0;
}
.open:hover :deep(img) {
  transform: scale(1.04);
}
.badge {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  background: white;
  border-radius: 1rem;
  padding: 0.25rem 0.6rem;
  font-size: 0.825rem;
  font-weight: 650;
}
.identity {
  display: grid;
  gap: 0.25rem;
  padding: 1rem 1rem 0;
}
.identity strong {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
article footer {
  padding: 0.9rem;
  gap: 0.45rem;
  margin-top: auto;
}
article .btn {
  padding: 0.4rem 0.65rem;
}
.del,
.close {
  margin-left: auto;
  width: 38px;
  display: grid;
  place-items: center;
}
.del:hover {
  color: var(--color-danger);
}
.close {
  font-size: 1.65rem;
}
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  border: none;
  border-radius: 1rem;
  width: min(96vw, 36rem);
  max-width: none;
  max-height: 94dvh;
  background: white;
  color: inherit;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: #200e1980;
  backdrop-filter: blur(4px);
}
dialog header,
dialog footer {
  background: white;
  position: sticky;
  padding: 1rem 1.35rem;
  z-index: 1;
}
dialog header {
  top: 0;
  border-bottom: 1px solid var(--color-border);
}
dialog footer {
  justify-content: flex-end;
  bottom: 0;
  border-top: 1px solid var(--color-border);
}
dialog footer .issue {
  width: 100%;
}
dialog h2 {
  font-size: 1.28rem;
}
fieldset {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1rem;
  padding: 1.25rem;
  border: 0;
  min-width: 0;
}
fieldset :is(img, video) {
  width: 100%;
  height: clamp(10rem, 27vh, 22rem);
  background: #21151b;
  object-fit: contain;
  border-radius: 0.55rem;
}
.field__input {
  width: 100%;
  min-height: 44px;
  font-size: 1rem;
}
select {
  appearance: none;
  background: var(--color-surface-2)
    url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='20' height='20'%3E%3Cpath d='M5 7l5 5 5-5' stroke='%2377213e' fill='none' stroke-width='2'/%3E%3C/svg%3E")
    no-repeat right 12px center;
  padding-right: 2.6rem;
}
fieldset :deep(.field__label),
fieldset :deep(.field__hint) {
  font-size: 0.88rem;
}
.line {
  cursor: pointer;
  flex-wrap: nowrap;
  min-height: 32px;
}
.line input {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.publish {
  font-weight: 700;
}
@media (max-width: 550px) {
  .tools input {
    width: 100%;
  }
  .tabs button {
    font-size: 0.875rem;
    padding: 0.45rem 0.5rem;
  }
  .actions {
    gap: 0.3rem;
  }
  .actions .btn {
    padding: 0.4rem 0.65rem;
  }
}
</style>
