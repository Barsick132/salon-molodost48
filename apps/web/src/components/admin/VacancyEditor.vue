<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Eye, X } from '@lucide/vue';
import { VacancyDetails, type Vacancy, type VacancyOptions } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { applicationLink } from '@/utils/vacancies';
import { Btn, Field, ImageUploader } from '@/components/ui';
import VacancyDetailsView from '@/components/public/VacancyDetailsView.vue';

const props = defineProps<{
  editing: 'settings' | 'new' | Vacancy;
  options: VacancyOptions;
  busy: boolean;
  error: string;
}>();
const emit = defineEmits<{
  save: [details: VacancyDetails];
  configure: [options: VacancyOptions];
  close: [];
}>();

const site = useSiteStore();
const dialog = ref<HTMLDialogElement>();
const settings = ref({ ...props.options });
const configure = props.editing === 'settings';
const draft = ref<VacancyDetails>({
  title: '',
  description: '',
  salary: '',
  schedule: '',
  experience: '',
  requirements: '',
  responsibilities: '',
  conditions: '',
  applyTo: '',
  imageUrl: '',
  photoFocus: 'center',
  alt: '',
  archived: false,
});
if (typeof props.editing === 'object') {
  const { id, ...details } = props.editing;
  draft.value = details;
}
const facts = [
  { key: 'salary', label: 'Зарплата', example: 'от 70 000 ₽' },
  { key: 'schedule', label: 'График', example: '2/2' },
  { key: 'experience', label: 'Опыт', example: 'от 1 года' },
] as const;
const lists = [
  { key: 'responsibilities', label: 'Обязанности' },
  { key: 'requirements', label: 'Требования' },
  { key: 'conditions', label: 'Условия' },
] as const;
const focusNames = {
  'left top': 'Сверху слева',
  'center top': 'Сверху',
  'right top': 'Сверху справа',
  'left center': 'Слева',
  center: 'По центру',
  'right center': 'Справа',
  'left bottom': 'Снизу слева',
  'center bottom': 'Снизу',
  'right bottom': 'Снизу справа',
} satisfies Record<VacancyDetails['photoFocus'], string>;
const contact = computed(() => applicationLink(draft.value, site.settings.contact)?.label);
const uploading = ref(false);
const uploadError = ref('');
const preview = ref(false);
const locked = computed(() => props.busy || uploading.value);
const checked = computed(() => VacancyDetails.safeParse(draft.value));
const contactError = computed(() => {
  const result = checked.value;
  if (!result.success)
    return result.error.issues.find((issue) => issue.path[0] === 'applyTo')?.message;
});
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());

async function upload(file: File) {
  if (locked.value) return;
  uploading.value = true;
  uploadError.value = '';
  const body = new FormData();
  body.append('file', file);
  try {
    const { url } = await api<{ url: string }>('/admin/vacancies/images', { method: 'POST', body });
    draft.value.imageUrl = url;
    draft.value.photoFocus = 'center';
    draft.value.alt = '';
  } catch (e) {
    uploadError.value =
      e instanceof ApiError ? e.message : 'Не удалось загрузить фотографию. Попробуйте ещё раз.';
  } finally {
    uploading.value = false;
  }
}

function save() {
  if (locked.value) return;
  if (configure) emit('configure', settings.value);
  else if (checked.value.success) emit('save', checked.value.data);
}
</script>

<template>
  <dialog
    ref="dialog"
    :class="{ wide: !configure }"
    aria-labelledby="vacancy-editor-title"
    @cancel.prevent="!locked && emit('close')"
  >
    <form @submit.prevent="save">
      <header>
        <h2 id="vacancy-editor-title">
          {{
            configure
              ? 'Настройки модуля'
              : editing === 'new'
                ? 'Новая вакансия'
                : 'Редактировать вакансию'
          }}
        </h2>
        <button
          type="button"
          aria-label="Закрыть"
          :disabled="locked"
          class="close"
          @click="emit('close')"
        >
          <X :size="20" aria-hidden="true" />
        </button>
      </header>
      <div v-if="configure" class="content">
        <fieldset :disabled="busy">
          <Field
            label="Название раздела"
            required
            hint="Заголовок страницы и название ссылки в меню."
          >
            <input
              autofocus
              v-model="settings.title"
              aria-label="Название раздела"
              class="field__input"
              required
              maxlength="48"
            />
          </Field>
          <Field label="Описание раздела">
            <textarea
              v-model="settings.description"
              aria-label="Описание раздела"
              class="field__input"
              rows="4"
              maxlength="500"
              placeholder="Расскажите о команде и атмосфере в салоне."
            />
          </Field>
        </fieldset>
      </div>
      <div v-else class="content split" :class="{ previewing: preview }">
        <fieldset :disabled="busy">
          <p class="hint">
            {{
              draft.archived
                ? 'Вакансия в архиве. Изменения не вернут её на сайт.'
                : options.enabled
                  ? 'После сохранения вакансия будет видна посетителям.'
                  : 'Вакансия появится на сайте после включения модуля.'
            }}
          </p>
          <Field label="Название вакансии" required>
            <input
              autofocus
              v-model="draft.title"
              required
              aria-label="Название вакансии"
              class="field__input"
              maxlength="100"
              placeholder="Например, стилист-колорист"
            />
          </Field>
          <div class="facts">
            <Field v-for="fact in facts" :key="fact.key" :label="fact.label">
              <input
                v-model="draft[fact.key]"
                class="field__input"
                maxlength="100"
                :aria-label="fact.label"
                :placeholder="fact.example"
              />
            </Field>
          </div>
          <Field label="Описание" required>
            <textarea
              v-model="draft.description"
              required
              aria-label="Описание"
              class="field__input"
              rows="4"
              maxlength="3000"
              placeholder="Кого вы ищете и чем интересна работа в вашем салоне?"
            />
          </Field>
          <ImageUploader
            label="Фотография вакансии"
            :model-value="draft.imageUrl.replace('/api/', '/api/admin/')"
            accept="image/jpeg,image/png,image/webp"
            :uploading="uploading"
            @file="upload"
            @clear="draft.imageUrl = draft.alt = uploadError = ''"
          />
          <p v-if="uploadError" role="alert" class="issue">{{ uploadError }}</p>
          <div v-if="draft.imageUrl" class="crop">
            <div class="focus-grid" role="radiogroup" aria-label="Кадрирование фотографии">
              <label v-for="(name, key) in focusNames" :key="key" :title="name">
                <input
                  v-model="draft.photoFocus"
                  type="radio"
                  name="focus"
                  :value="key"
                  :aria-label="name"
                />
              </label>
            </div>
            <div>
              <strong>Кадрирование</strong>
              <p class="hint">Выберите часть фото, которая должна остаться в кадре при обрезке.</p>
            </div>
          </div>
          <Field
            v-if="draft.imageUrl"
            label="Описание фотографии"
            hint="Коротко опишите изображение для экранных дикторов."
          >
            <input
              v-model="draft.alt"
              class="field__input"
              aria-label="Описание фотографии"
              maxlength="200"
            />
          </Field>
          <section>
            <h3>Подробнее о работе</h3>
            <p class="hint">
              Каждый пункт начните с новой строки. Пустые разделы на сайте не появятся.
            </p>
          </section>
          <Field v-for="list in lists" :key="list.key" :label="list.label">
            <textarea
              v-model="draft[list.key]"
              :aria-label="list.label"
              class="field__input"
              rows="3"
              maxlength="2000"
            />
          </Field>
          <Field
            label="Куда откликаться"
            :error="contactError"
            :hint="
              !draft.applyTo.trim() && contact
                ? 'По умолчанию отклики направляются на ' + contact
                : 'Укажите email, телефон или HTTPS-ссылку на анкету или мессенджер.'
            "
          >
            <input
              v-model="draft.applyTo"
              aria-label="Куда откликаться"
              :aria-invalid="!!contactError"
              class="field__input"
              placeholder="Email, телефон или HTTPS-ссылка"
              maxlength="500"
            />
          </Field>
          <p v-if="!draft.applyTo.trim() && !contact" class="warning" role="status">
            Не указаны почта и телефон салона. Без контакта для отклика кандидат увидит только
            ссылку на страницу контактов.
          </p>
        </fieldset>
        <aside aria-label="Предпросмотр вакансии">
          <h3><Eye :size="18" aria-hidden="true" /> Предпросмотр</h3>
          <VacancyDetailsView v-if="draft.title.trim()" :item="draft" preview />
          <p v-else class="preview-hint">
            Введите название вакансии, чтобы увидеть её на странице салона.
          </p>
        </aside>
      </div>
      <footer>
        <p v-if="error" class="issue" role="alert">{{ error }}</p>
        <button
          v-if="!configure"
          type="button"
          class="preview-switch btn"
          :aria-pressed="preview"
          @click="preview = !preview"
        >
          <Eye :size="16" aria-hidden="true" /> {{ preview ? 'Вернуться к форме' : 'Предпросмотр' }}
        </button>
        <Btn :disabled="locked" @click="emit('close')">Отмена</Btn>
        <Btn
          type="submit"
          variant="primary"
          :loading="busy"
          :disabled="uploading || (configure ? !settings.title.trim() : !checked.success)"
          >Сохранить</Btn
        >
      </footer>
    </form>
  </dialog>
</template>

<style scoped>
dialog {
  position: fixed;
  inset: 0;
  margin: auto;
  width: min(96vw, 36rem);
  max-width: none;
  max-height: 96dvh;
  border: 1px solid var(--color-border);
  border-radius: 1rem;
  background: var(--color-surface-1);
  color: inherit;
  overflow: hidden;
  --pad: clamp(0.9rem, 2vw, 1.4rem);
}
dialog.wide {
  width: min(96vw, 78rem);
}
dialog::backdrop {
  background: rgb(0 0 0 / 56%);
  backdrop-filter: blur(4px);
}
form {
  display: grid;
  grid-template-rows: auto minmax(0, 1fr) auto;
  max-height: calc(96dvh - 2px);
}
header,
footer,
aside h3 {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
header,
footer {
  padding: 0.65rem var(--pad);
}
header {
  justify-content: space-between;
  border-bottom: 1px solid var(--color-border);
}
h2 {
  font-size: 1.22rem;
}
h3 {
  font-size: 1.05rem;
}
.close {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  flex-shrink: 0;
}
.content {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  min-height: 0;
}
.split {
  grid-template-columns: minmax(0, 1fr) minmax(0, 1.1fr);
}
fieldset,
aside {
  min-width: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: var(--pad);
}
fieldset {
  display: grid;
  gap: 1rem;
  grid-template-columns: minmax(0, 1fr);
  border: 0;
  align-content: start;
  container-type: inline-size;
}
.hint,
.preview-hint,
.issue,
.warning,
.field :deep(.field__label) {
  font-size: 0.89rem;
}
.hint,
.preview-hint {
  color: var(--color-text-secondary);
}
section {
  padding-top: 1.2rem;
  border-top: 1px solid var(--color-border);
}
section .hint {
  margin-top: 0.3rem;
}
.facts {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.6rem;
}
@container (max-width: 24rem) {
  .facts {
    grid-template-columns: 1fr 1fr;
  }
  .facts .field:first-child {
    grid-column: 1/-1;
  }
}
.field__input {
  width: 100%;
  min-width: 0;
  min-height: 44px;
  font-size: 1rem;
}
textarea {
  resize: vertical;
}
.issue {
  color: var(--color-danger);
}
.warning {
  color: var(--color-warning);
}
aside {
  background: var(--color-bg);
  border-left: 1px solid var(--color-border);
}
aside h3 {
  margin-bottom: 1.35rem;
}
.preview-hint {
  max-width: 31ch;
  margin: 4rem auto;
  text-align: center;
}
.crop {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.crop p {
  margin-top: 0.25rem;
}
.focus-grid {
  display: grid;
  grid-template-columns: repeat(3, 2.4rem);
  flex: none;
  background: var(--color-surface-2);
  border-radius: 0.6rem;
  border: 1px solid var(--color-border);
}
.focus-grid label {
  display: grid;
  place-items: center;
  cursor: pointer;
  aspect-ratio: 1;
}
.focus-grid input {
  appearance: none;
  width: 0.75rem;
  height: 0.75rem;
  border-radius: 50%;
  background: var(--color-border-strong);
  cursor: pointer;
}
.focus-grid label:hover input,
.focus-grid input:checked {
  background: var(--color-link);
  box-shadow:
    0 0 0 4px var(--color-surface-2),
    0 0 0 6px var(--color-link);
}
footer {
  flex-wrap: wrap;
  justify-content: flex-end;
  border-top: 1px solid var(--color-border);
}
footer .issue {
  width: 100%;
}
.preview-switch {
  display: none;
}
@media (max-width: 860px) {
  dialog.wide {
    width: min(96vw, 40rem);
  }
  .split {
    grid-template-columns: minmax(0, 1fr);
  }
  aside {
    display: none;
    border-left: none;
  }
  .previewing aside {
    display: block;
  }
  .previewing fieldset {
    display: none;
  }
  .preview-switch {
    display: inline-flex;
    margin-right: auto;
  }
}
@media (max-width: 510px) {
  .preview-switch {
    width: 100%;
  }
  footer .btn {
    flex-grow: 1;
  }
}
</style>
