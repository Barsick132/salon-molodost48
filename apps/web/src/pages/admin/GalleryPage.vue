<script setup lang="ts">
import { computed, onMounted, ref, nextTick } from 'vue';
import { ImagePlus, Trash2, X } from '@lucide/vue';
import {
  canDeleteGalleryWork,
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
import { useAuthStore } from '@/stores/auth';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import type { ServiceCategorySummary } from '@/types/services';
import type { BlockBase } from '@/stores/blocks';
import { Field, NativeSelect } from '@/components/ui';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import WorkThumb from '@/components/public/WorkThumb.vue';

type AdminGallery = Gallery & { revision: number };
const site = useSiteStore();
const auth = useAuthStore();
const canDelete = computed(() => canDeleteGalleryWork(auth.user?.role));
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
const showArchived = ref(false);
const archivedCount = computed(() => data.value.items.filter((item) => item.archived).length);
const canRestore = computed(() => data.value.items.some((i) => i.archived && !i.deletionPending));
const activeCount = computed(() => data.value.items.length - archivedCount.value);
const filtered = computed(() => {
  const query = search.value.trim().toLowerCase();
  return data.value.items.filter(
    (item) =>
      (showArchived.value || !item.archived) &&
      (!query || [item.title, item.description, item.alt].join(' ').toLowerCase().includes(query)),
  );
});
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
  site.settings.gallery = enabled && activeCount.value ? { title, inNav } : null;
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
    const { id, title, description, alt, categoryId, showTitle, showDescription } = draft.value;
    return update(
      'items/' + id,
      'PATCH',
      { title, description, alt, categoryId, showTitle, showDescription },
      'Изменения сохранены',
    );
  }
  return update('options', 'PUT', settings.value, 'Настройки сохранены');
}
async function switchModule() {
  const enabled = !data.value.options.enabled;
  if (
    enabled &&
    activeCount.value &&
    !(await confirm.confirm({
      title: 'Включить галерею?',
      message:
        'Посетители увидят все работы, кроме архивных. Включённые подборки появятся на главной.',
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
function toggleArchive(item: Work) {
  return update(
    'items/' + item.id,
    'PATCH',
    { archived: !item.archived },
    item.archived ? 'Работа возвращена из архива' : 'Работа отправлена в архив',
  );
}
const megabytes = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const workSize = ({ size }: Work) =>
  size < 1048576 ? Math.ceil(size / 1024) + ' КБ' : megabytes.format(size / 1048576) + ' МБ';
const deleteLabel = (item: Work) =>
  item.deletionPending ? 'Завершить удаление' : 'Удалить навсегда';

async function deleteWork(item: Work) {
  if (!item.archived || !canDelete.value || busy.value) return;
  const revision = data.value.revision;
  const kind = isVideo(item) ? 'Видео' : 'Фото';
  const name = item.title
    ? '«' + item.title + '»'
    : 'без названия от ' + new Date(item.createdAt).toLocaleString('ru-RU');
  const preview = item.thumbnail ? (isVideo(item) ? ' и обложку' : ' и миниатюру') : '';
  const approved = await confirm.confirmDanger({
    title: item.deletionPending
      ? 'Завершить удаление?'
      : 'Удалить ' + kind.toLowerCase() + ' навсегда?',
    message:
      `${kind} ${name} · ${workSize(item)}\n\n` +
      `Удалим с сервера оригинал${preview}. Восстановить работу из архива будет нельзя.`,
    confirmLabel: deleteLabel(item),
  });
  if (!approved || busy.value || !canDelete.value) return;
  busy.value = true;
  error.value = notice.value = '';
  try {
    apply(
      await api<AdminGallery>('/admin/gallery/items/' + item.id + '/permanent', {
        method: 'DELETE',
        headers: { 'If-Match': String(revision) },
      }),
    );
    notice.value = 'Работа удалена навсегда';
  } catch (e) {
    // The server may have removed some or all files before losing the response.
    const latest = await api<AdminGallery>('/admin/gallery', { cache: 'no-store' }).catch(
      () => null,
    );
    if (!latest) {
      failed.value = true;
      return;
    }
    apply(latest);
    const current = latest.items.find((i) => i.id === item.id);
    if (!current) notice.value = 'Этой работы больше нет в галерее';
    else if (!current.archived) error.value = 'Работу уже вернули из архива. Она не удалена.';
    else error.value = trouble(e);
  } finally {
    busy.value = false;
  }
}
async function upload(files?: FileList | null) {
  dragging.value = false;
  if (!files?.length || busy.value) return;
  const queue = Array.from(files);
  if (fileInput.value) fileInput.value.value = '';
  busy.value = true;
  error.value = notice.value = search.value = '';
  const issues: string[] = [];
  let uploadedId = '';
  let done = 0;
  for (const [i, file] of queue.entries()) {
    progress.value = 'Загрузка ' + (i + 1) + ' из ' + queue.length;
    if (data.value.items.length + done >= MAX_GALLERY_ITEMS) {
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
      uploadedId = response.item.id;
      const cover = await thumbnail(file);
      if (cover) {
        try {
          await api('/admin/gallery/files/' + uploadedId + '/preview', {
            method: 'POST',
            body: cover,
          });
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
    if (done) notice.value = 'Загружено работ — ' + done + '.';
    if (uploadedId && queue.length === 1) {
      const current = data.value.items.find((item) => item.id === uploadedId);
      if (current) edit(current);
    }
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
      <ModuleHeader
        label="Фото и видео"
        :title="data.options.title"
        :enabled="data.options.enabled"
        :busy="busy"
        @configure="edit()"
        @toggle="switchModule"
      >
        <template #status>
          {{
            !data.options.enabled
              ? 'Галерея скрыта от посетителей'
              : activeCount
                ? 'Галерея доступна на сайте'
                : 'Галерея пока пуста'
          }}
        </template>
        <template v-if="!data.options.enabled">
          После включения модуля посетители увидят все работы, кроме архивных.
        </template>
        <template v-else-if="!activeCount">
          Загрузите работу{{ canRestore ? ' или верните её из архива' : '' }}, чтобы галерея
          появилась на сайте.
        </template>
        <template v-else>
          {{ data.options.inNav ? 'Ссылка в меню видна.' : 'Ссылка в меню скрыта.' }}
        </template>
        <template #links>
          <RouterLink
            v-if="data.options.enabled && activeCount"
            class="btn"
            to="/gallery"
            target="_blank"
            >Открыть галерею</RouterLink
          >
          <RouterLink class="btn" :to="blockLink">{{
            slots.length ? 'Блок на главной' : 'Добавить на главную'
          }}</RouterLink>
        </template>
      </ModuleHeader>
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
        aria-describedby="gallery-upload-hint"
        :class="{ dragging }"
        :disabled="busy || data.items.length >= MAX_GALLERY_ITEMS"
        @click="fileInput?.click()"
        @dragover.prevent="dragging = true"
        @dragleave="dragging = false"
        @drop.prevent="upload($event.dataTransfer?.files)"
      >
        <ImagePlus :size="32" aria-hidden="true" />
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
      <p id="gallery-upload-hint" class="upload-hint">
        {{
          data.options.enabled
            ? 'Новые фото и видео появятся на сайте сразу после загрузки.'
            : 'Можно выбрать несколько файлов или перетащить их сюда.'
        }}
      </p>
      <template v-if="data.items.length">
        <div class="tools">
          <p v-if="search.trim()">Найдено {{ filtered.length }}</p>
          <p v-else>Активные {{ activeCount }}</p>
          <input
            class="field__input"
            type="search"
            v-model="search"
            placeholder="Поиск по подписям"
            aria-label="Поиск по подписям"
          />
          <label class="line">
            <input v-model="showArchived" type="checkbox" aria-label="Показать архивные" />
            Показать архивные
            <span class="count">{{ archivedCount }}</span>
          </label>
        </div>
        <p v-if="!activeCount && !showArchived">
          Все работы в архиве. Включите «Показать архивные», чтобы увидеть их.
        </p>
        <p v-else-if="!filtered.length">По этому запросу работ не найдено.</p>
        <div class="shelf">
          <article v-for="item in filtered" :key="item.id" :class="{ archived: item.archived }">
            <div v-if="item.deletionPending" class="open pending">
              <Trash2 :size="26" aria-hidden="true" />
              <p>Удаление не завершено</p>
              <small v-if="!canDelete">Обратитесь к администратору.</small>
            </div>
            <button
              v-else
              class="open"
              type="button"
              @click="edit(item)"
              :disabled="busy"
              :aria-label="'Редактировать ' + (item.title || (isVideo(item) ? 'видео' : 'фото'))"
            >
              <WorkThumb :item="item" admin />
              <span v-if="item.archived" class="badge">В архиве</span>
            </button>
            <div class="identity">
              <strong>{{
                item.title || (isVideo(item) ? 'Видео' : 'Фото') + ' без названия'
              }}</strong
              ><small
                >{{ new Date(item.createdAt).toLocaleDateString('ru-RU') }} ·
                {{ workSize(item) }}</small
              >
            </div>
            <footer>
              <template v-if="!item.deletionPending">
                <button class="btn" :disabled="busy" @click="edit(item)">Изменить</button>
                <button
                  class="btn"
                  :disabled="busy"
                  :class="{ 'btn--primary': item.archived }"
                  @click="toggleArchive(item)"
                >
                  {{ item.archived ? 'Вернуть из архива' : 'Отправить в архив' }}
                </button>
              </template>
              <button
                v-if="item.archived && canDelete"
                type="button"
                class="btn remove"
                :disabled="busy"
                @click="deleteWork(item)"
              >
                <Trash2 :size="17" aria-hidden="true" />
                {{ deleteLabel(item) }}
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
            <X :size="20" aria-hidden="true" />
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
            <p v-if="draft.archived">Работа в архиве. Посетители её не видят.</p>
            <p v-else-if="!data.options.enabled">
              Работа появится на сайте после включения модуля.
            </p>
            <p v-else>Работа уже видна на сайте.</p>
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
              <NativeSelect v-model="draft.categoryId">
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
              </NativeSelect>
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
.tools,
footer,
.drop,
.line {
  display: flex;
  gap: 0.65rem;
  align-items: center;
  flex-wrap: wrap;
}
header,
.tools {
  justify-content: space-between;
  gap: 1rem;
}
p,
small {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
article,
.drop {
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: 1rem;
}
.btn,
.close {
  min-height: 42px;
}
.drop {
  position: relative;
  padding: clamp(1.4rem, 3vw, 2.65rem) 1rem;
  gap: 1.2rem;
  justify-content: center;
  border: 1px dashed var(--color-border-strong);
  color: var(--color-link);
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
.upload-hint {
  margin-top: -0.75rem;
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
  background: color-mix(in srgb, var(--color-success) 10%, var(--color-surface-1));
  color: var(--color-success);
}
.tools {
  row-gap: 0.5rem;
}
.tools p {
  font-variant-numeric: tabular-nums;
}
.tools .field__input {
  flex: 1 1 14rem;
  max-width: 24rem;
  margin-left: auto;
}
.tools .line {
  min-height: 44px;
  font-size: 0.92rem;
  font-weight: 600;
}
.count {
  min-width: 1.6rem;
  text-align: center;
  padding: 0.15rem 0.4rem;
  border-radius: 2rem;
  background: var(--color-surface-3);
  font-variant-numeric: tabular-nums;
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
.archived .work-thumb {
  opacity: 0.65;
}
.pending {
  display: grid;
  place-content: center;
  justify-items: center;
  gap: 0.5rem;
  padding: 1rem;
  text-align: center;
  background: var(--color-surface-2);
}
.open:hover :deep(img) {
  transform: scale(1.04);
}
.badge {
  position: absolute;
  top: 0.75rem;
  left: 0.75rem;
  background: var(--color-surface-1);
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
  padding: 0.8rem;
  gap: 0.4rem;
  margin-top: auto;
}
article .btn {
  flex-grow: 1;
  padding: 0.4rem 0.5rem;
  min-height: 44px;
}
article .remove {
  flex-basis: 100%;
  color: var(--color-danger);
  border-color: color-mix(in srgb, var(--color-danger) 40%, transparent);
}
article .remove:hover:not(:disabled) {
  border-color: var(--color-danger);
  background: color-mix(in srgb, var(--color-danger) 8%, var(--color-surface-1));
}
.close {
  margin-left: auto;
  width: 44px;
  height: 44px;
  display: grid;
  place-items: center;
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
  background: var(--color-surface-1);
  color: inherit;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: rgb(17 7 13 / 58%);
  backdrop-filter: blur(4px);
}
dialog header,
dialog footer {
  background: var(--color-surface-1);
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
  background: var(--color-bg);
  object-fit: contain;
  border-radius: 0.55rem;
}
.field__input {
  width: 100%;
  min-height: 44px;
  font-size: 1rem;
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
@media (max-width: 620px) {
  .tools .field__input {
    order: -1;
    flex-basis: 100%;
    max-width: none;
  }
}
@media (max-width: 380px) {
  .tools {
    column-gap: 0.4rem;
  }
  .tools .line {
    gap: 0.4rem;
  }
}
</style>
