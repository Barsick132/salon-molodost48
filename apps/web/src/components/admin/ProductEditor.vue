<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { ShoppingBag, Eye, X } from '@lucide/vue';
import { ProductDetails, type Product, type ProductOptions } from '@molodost/shared';
import ModulePhoto from './ModulePhoto.vue';
import { useListingPhoto } from './useListingPhoto';
import { api } from '@/api/client';
import type { ServiceCategorySummary } from '@/types/services';
import { useSiteStore } from '@/stores/site';
import { Btn, Field, NativeSelect } from '@/components/ui';
import ProductDetailsView from '@/components/public/ProductDetailsView.vue';

const props = defineProps<{
  editing: 'settings' | 'new' | Product;
  options: ProductOptions;
  categories: string[];
  busy: boolean;
  error: string;
}>();
const emit = defineEmits<{
  save: [details: ProductDetails | FormData];
  configure: [options: ProductOptions];
  close: [];
}>();

const dialog = ref<HTMLDialogElement>();
const settings = ref({ ...props.options });
const configure = props.editing === 'settings';
const site = useSiteStore();
const services = ref<ServiceCategorySummary[]>([]);
const serviceLoad = ref<'idle' | 'loading' | 'failed' | 'loaded'>('idle');
const controller = new AbortController();
async function loadServices() {
  serviceLoad.value = 'loading';
  try {
    const catalog = await api<{ categories: ServiceCategorySummary[] }>('/services', {
      signal: controller.signal,
    });
    services.value = catalog.categories.filter((category) => category.services.length);
    serviceLoad.value = 'loaded';
  } catch {
    if (!controller.signal.aborted) serviceLoad.value = 'failed';
  }
}

// The empty price is a form state only. The schema enforces a positive integer on save.
type Draft = Omit<ProductDetails, 'price'> & { price: number | '' };
const draft = ref<Draft>({
  title: '',
  description: '',
  price: '',
  brand: '',
  category: '',
  volume: '',
  badge: '',
  usage: '',
  serviceCategoryId: '',
  imageUrl: '',
  photoFocus: 'center',
  alt: '',
  archived: false,
  demo: false,
});
if (typeof props.editing === 'object') {
  const { id, ...details } = props.editing;
  draft.value = details;
}
const { previewItem, replacePhoto, withPhoto } = useListingPhoto(draft);
const preview = ref(false);
const checked = computed(() => ProductDetails.safeParse(draft.value));
const linkedService = computed(() =>
  services.value.find((category) => category.id === draft.value.serviceCategoryId),
);
const previewProduct = computed(() => ({
  ...previewItem.value,
  price: Number(previewItem.value.price),
}));
const invalidPrice = computed(() => {
  const result = checked.value;
  return (
    draft.value.price !== '' &&
    !result.success &&
    result.error.issues.some((issue) => issue.path[0] === 'price')
  );
});
const visibility = computed(() => {
  if (draft.value.archived) return 'Товар в архиве. Изменения не вернут его на сайт.';
  if (!props.options.enabled) return 'Модуль выключен. Товар увидит только команда салона.';
  return 'Посетители увидят товар сразу после сохранения.';
});
onMounted(() => {
  dialog.value?.showModal();
  if (!configure && site.settings.pages.servicesEnabled) void loadServices();
});
onBeforeUnmount(() => {
  controller.abort();
  dialog.value?.close();
});

function save() {
  if (props.busy) return;
  if (configure) {
    if (settings.value.title.trim()) emit('configure', settings.value);
  } else if (checked.value.success) emit('save', withPhoto(checked.value.data));
}
</script>

<template>
  <dialog
    ref="dialog"
    :class="{ wide: !configure }"
    aria-labelledby="product-editor-title"
    @cancel.prevent="!busy && emit('close')"
  >
    <form @submit.prevent="save">
      <header>
        <h2 id="product-editor-title">
          {{
            configure
              ? 'Настройки модуля'
              : editing === 'new'
                ? 'Новый товар'
                : 'Редактировать товар'
          }}
        </h2>
        <button
          type="button"
          aria-label="Закрыть"
          :disabled="busy"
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
              placeholder="Короткий текст под заголовком каталога."
            />
          </Field>
        </fieldset>
      </div>
      <div v-else class="content split" :class="{ previewing: preview }">
        <fieldset :disabled="busy">
          <p class="visibility hint" role="status">
            <ShoppingBag :size="18" aria-hidden="true" />{{ visibility }}
          </p>
          <Field label="Название товара" required>
            <input
              autofocus
              v-model="draft.title"
              required
              aria-label="Название товара"
              class="field__input"
              maxlength="100"
              placeholder="Например, масло для волос"
            />
          </Field>
          <div class="pair">
            <Field label="Бренд">
              <input v-model="draft.brand" aria-label="Бренд" class="field__input" maxlength="80" />
            </Field>
            <Field label="Категория товара">
              <input
                v-model="draft.category"
                aria-label="Категория товара"
                class="field__input"
                maxlength="60"
                :list="categories.length ? 'product-categories' : undefined"
                placeholder="Уход за волосами"
              />
              <datalist v-if="categories.length" id="product-categories">
                <option v-for="name in categories" :key="name" :value="name" />
              </datalist>
            </Field>
            <Field
              label="Цена, ₽"
              required
              :error="invalidPrice ? 'Укажите целое число от 1 до 9 999 999' : undefined"
            >
              <input
                v-model.number="draft.price"
                aria-label="Цена, ₽"
                type="number"
                inputmode="numeric"
                min="1"
                step="1"
                max="9999999"
                required
                :aria-invalid="invalidPrice"
                class="field__input"
              />
            </Field>
            <Field label="Объём">
              <input
                v-model="draft.volume"
                aria-label="Объём"
                class="field__input"
                maxlength="40"
                placeholder="50 мл"
              />
            </Field>
          </div>
          <Field label="Метка">
            <input
              v-model="draft.badge"
              aria-label="Метка"
              class="field__input"
              maxlength="40"
              placeholder="Например, новинка или выбор мастера"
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
              placeholder="Кому подойдёт средство и какого эффекта ждать?"
            />
          </Field>
          <Field label="Как использовать">
            <textarea
              v-model="draft.usage"
              aria-label="Как использовать"
              class="field__input"
              rows="3"
              maxlength="1600"
              placeholder="Когда наносить, в каком количестве и как часто"
            />
          </Field>
          <Field
            v-if="services.length || draft.serviceCategoryId"
            label="Связанные услуги"
            hint="В карточке товара появится ссылка на выбранную категорию прайса, пока она доступна на сайте."
          >
            <NativeSelect
              v-model="draft.serviceCategoryId"
              aria-label="Связанные услуги"
              :disabled="serviceLoad === 'loading'"
            >
              <option value="">Без ссылки</option>
              <option
                v-if="draft.serviceCategoryId && !linkedService"
                :value="draft.serviceCategoryId"
              >
                {{ serviceLoad === 'loading' ? 'Загружаем…' : 'Категория недоступна' }}
              </option>
              <option v-for="category in services" :key="category.id" :value="category.id">
                {{ category.name }}
              </option>
            </NativeSelect>
          </Field>
          <p v-if="serviceLoad === 'failed'" class="hint" role="status">
            Не удалось загрузить услуги.
            <button type="button" class="retry" @click="loadServices">Повторить</button>
          </p>
          <p
            v-else-if="serviceLoad === 'loading' && !draft.serviceCategoryId"
            class="hint"
            role="status"
          >
            Загружаем категории услуг…
          </p>
          <label class="demo">
            <input type="checkbox" v-model="draft.demo" aria-label="Демонстрационный товар" />
            <span
              >Демонстрационный товар<small class="hint"
                >У карточки появится пометка «Демо», а кнопка проверки наличия скроется.</small
              ></span
            >
          </label>
          <ModulePhoto
            label="Фотография товара"
            :image-url="previewItem.imageUrl"
            v-model:photo-focus="draft.photoFocus"
            v-model:alt="draft.alt"
            @replace="replacePhoto"
          />
        </fieldset>
        <aside aria-label="Предпросмотр товара">
          <h3><Eye :size="18" aria-hidden="true" /> Предпросмотр</h3>
          <ProductDetailsView
            v-if="draft.title.trim()"
            :item="previewProduct"
            :category="linkedService"
            preview
          />
          <p v-else class="preview-hint">
            Введите название товара, чтобы увидеть карточку на сайте.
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
        <Btn :disabled="busy" @click="emit('close')">Отмена</Btn>
        <Btn
          type="submit"
          variant="primary"
          :loading="busy"
          :disabled="configure ? !settings.title.trim() : !checked.success"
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
.pair {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.85rem;
  align-items: start;
}
@container (max-width: 23rem) {
  .pair {
    grid-template-columns: minmax(0, 1fr);
  }
}
.demo {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  cursor: pointer;
}
.demo small {
  display: block;
}
.demo input {
  width: 1.2rem;
  height: 1.2rem;
  flex-shrink: 0;
}
.retry {
  color: var(--color-link);
  text-decoration: underline;
}
</style>
