<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { CalendarDays, Eye, X } from '@lucide/vue';
import {
  PromotionDetails,
  promotionStatus,
  type Promotion,
  type PromotionOptions,
} from '@molodost/shared';
import ModulePhoto from './ModulePhoto.vue';
import { Btn, Field } from '@/components/ui';
import PromotionDetailsView from '@/components/public/PromotionDetailsView.vue';

const props = defineProps<{
  editing: 'settings' | 'new' | Promotion;
  options: PromotionOptions;
  today: string;
  busy: boolean;
  error: string;
}>();
const emit = defineEmits<{
  save: [details: PromotionDetails];
  configure: [options: PromotionOptions];
  close: [];
}>();

const dialog = ref<HTMLDialogElement>();
const settings = ref({ ...props.options });
const configure = props.editing === 'settings';
const draft = ref<PromotionDetails>({
  title: '',
  description: '',
  badge: '',
  conditions: '',
  startDate: '',
  endDate: '',
  imageUrl: '',
  photoFocus: 'center',
  alt: '',
  archived: false,
});
if (typeof props.editing === 'object') {
  const { id, ...details } = props.editing;
  draft.value = details;
}
const uploading = ref(false);
const preview = ref(false);
const locked = computed(() => props.busy || uploading.value);
const checked = computed(() => PromotionDetails.safeParse(draft.value));
function dateError(field: 'startDate' | 'endDate') {
  const result = checked.value;
  if (!result.success) return result.error.issues.find((issue) => issue.path[0] === field)?.message;
}
const visibility = computed(() => {
  const status = promotionStatus(draft.value, props.today);
  if (status === 'archived') return 'Акция в архиве. Изменения не вернут её на сайт.';
  if (dateError('startDate') || dateError('endDate')) return 'Проверьте срок действия акции.';
  if (status === 'expired')
    return 'Срок акции уже истёк. Измените дату окончания, чтобы снова показать её на сайте.';
  if (!props.options.enabled) return 'Модуль выключен. Акцию увидите только вы.';
  return status === 'scheduled'
    ? 'Акция появится на сайте в день начала.'
    : 'Посетители увидят акцию сразу после сохранения.';
});
onMounted(() => dialog.value?.showModal());
onBeforeUnmount(() => dialog.value?.close());

function save() {
  if (locked.value) return;
  if (configure) {
    if (settings.value.title.trim()) emit('configure', settings.value);
  } else if (checked.value.success) emit('save', checked.value.data);
}
</script>

<template>
  <dialog
    ref="dialog"
    :class="{ wide: !configure }"
    aria-labelledby="promotion-editor-title"
    @cancel.prevent="!locked && emit('close')"
  >
    <form @submit.prevent="save">
      <header>
        <h2 id="promotion-editor-title">
          {{
            configure
              ? 'Настройки модуля'
              : editing === 'new'
                ? 'Новая акция'
                : 'Редактировать акцию'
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
              placeholder="Короткий текст под заголовком страницы акций."
            />
          </Field>
        </fieldset>
      </div>
      <div v-else class="content split" :class="{ previewing: preview }">
        <fieldset :disabled="busy">
          <p class="visibility hint" role="status">
            <CalendarDays :size="18" aria-hidden="true" />{{ visibility }}
          </p>
          <Field label="Название акции" required>
            <input
              autofocus
              v-model="draft.title"
              required
              aria-label="Название акции"
              class="field__input"
              maxlength="100"
              placeholder="Например, уход в подарок к окрашиванию"
            />
          </Field>
          <Field label="Метка" hint="Короткий акцент на карточке акции.">
            <input
              v-model="draft.badge"
              aria-label="Метка"
              class="field__input"
              maxlength="40"
              placeholder="Например, −20% или Подарок"
            />
          </Field>
          <Field label="Описание" required>
            <textarea
              v-model="draft.description"
              required
              aria-label="Описание"
              class="field__input"
              rows="4"
              maxlength="3000"
              placeholder="Что входит в предложение и как им воспользоваться?"
            />
          </Field>
          <div class="dates">
            <Field label="Дата начала" :error="dateError('startDate')">
              <input
                v-model="draft.startDate"
                aria-label="Дата начала"
                type="date"
                max="9999-12-31"
                :aria-invalid="!!dateError('startDate')"
                class="field__input"
              />
            </Field>
            <Field label="Дата окончания" :error="dateError('endDate')">
              <input
                v-model="draft.endDate"
                aria-label="Дата окончания"
                type="date"
                max="9999-12-31"
                :min="draft.startDate || undefined"
                :aria-invalid="!!dateError('endDate')"
                class="field__input"
              />
            </Field>
            <p class="hint">
              Обе даты включительно, по московскому времени. Для бессрочной акции оставьте дату
              окончания пустой.
            </p>
          </div>
          <Field label="Условия">
            <textarea
              v-model="draft.conditions"
              aria-label="Условия"
              class="field__input"
              rows="3"
              maxlength="1600"
              placeholder="Ограничения по дням, мастерам или сочетанию с другими скидками"
            />
          </Field>
          <ModulePhoto
            section="promotions"
            label="Фотография акции"
            v-model:image-url="draft.imageUrl"
            v-model:photo-focus="draft.photoFocus"
            v-model:alt="draft.alt"
            v-model:uploading="uploading"
          />
        </fieldset>
        <aside aria-label="Предпросмотр акции">
          <h3><Eye :size="18" aria-hidden="true" /> Предпросмотр</h3>
          <PromotionDetailsView v-if="draft.title.trim()" :item="draft" preview />
          <p v-else class="preview-hint">
            Введите название акции, чтобы увидеть, как она будет выглядеть на сайте.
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
.visibility {
  display: flex;
  gap: 0.55rem;
  align-items: center;
}
.visibility svg {
  color: var(--color-link);
}
.dates {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 11rem), 1fr));
  gap: 0.6rem;
}
.dates p {
  grid-column: 1/-1;
}
.dates :deep(.field__error) {
  font-size: 0.875rem;
}
</style>
