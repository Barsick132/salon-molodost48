<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { Eye, X } from '@lucide/vue';
import { VacancyDetails, type Vacancy, type VacancyOptions } from '@molodost/shared';
import ModulePhoto from './ModulePhoto.vue';
import { useSiteStore } from '@/stores/site';
import { applicationLink } from '@/utils/vacancies';
import { Btn, Field } from '@/components/ui';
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
const contact = computed(() => applicationLink(draft.value, site.settings.contact)?.label);
const uploading = ref(false);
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
          <ModulePhoto
            section="vacancies"
            label="Фотография вакансии"
            v-model:image-url="draft.imageUrl"
            v-model:photo-focus="draft.photoFocus"
            v-model:alt="draft.alt"
            v-model:uploading="uploading"
          />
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

<style scoped src="./module-editor.css"></style>

<style scoped>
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
.warning {
  font-size: 0.89rem;
  color: var(--color-warning);
}
</style>
