<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { Archive, ArchiveRestore, ShoppingBag, Eye, House, Pencil, Plus, Undo2 } from '@lucide/vue';
import { MAX_PRODUCTS, ProductOptions } from '@molodost/shared';
import ModuleHeader from '@/components/admin/ModuleHeader.vue';
import OrderControls from '@/components/admin/OrderControls.vue';
import ProductEditor from '@/components/admin/ProductEditor.vue';
import { Btn, Flash } from '@/components/ui';
import { useDialog } from '@/composables/useDialog';
import { useAdminListing } from '@/composables/useAdminListing';
import { formatProductPrice } from '@/utils/products';

const dialog = useDialog();
const search = ref('');
const query = computed(() => search.value.trim().toLowerCase());
const {
  data,
  loading,
  failed,
  busy,
  error,
  notice,
  editor,
  showArchived,
  selected,
  archivedCount,
  filtered,
  previousOrder,
  load,
  edit,
  update,
  save,
  toggleArchive,
  move,
  startDrag,
  dragOver,
  dropOn,
  endDrag,
  dragClasses,
} = useAdminListing('products', ProductOptions.parse({}), (item) =>
  [item.title, item.brand, item.category, item.badge, item.volume]
    .join(' ')
    .toLowerCase()
    .includes(query.value),
);
watch(search, () => {
  previousOrder.value = undefined;
  endDrag();
});
const categories = computed(() => [
  ...new Set(data.value.items.map((item) => item.category).filter(Boolean)),
]);
const activeCount = computed(() => data.value.items.length - archivedCount.value);
const published = computed(() => data.value.options.enabled && activeCount.value > 0);

async function submit(details: Parameters<typeof save>[0]) {
  await save(details);
  if (!error.value) search.value = '';
}

async function switchModule() {
  const enabled = !data.value.options.enabled;
  if (
    enabled &&
    activeCount.value &&
    !(await dialog.confirm({
      title: 'Включить товары?',
      message:
        'Все товары вне архива появятся в каталоге. На главной будут видны только выбранные товары, если их блок включён.',
      confirmLabel: 'Включить',
    }))
  )
    return;
  await update(
    '/options',
    { ...data.value.options, enabled },
    enabled ? 'Модуль включён' : 'Модуль выключен',
  );
}
</script>

<template>
  <div class="products module-list">
    <div v-if="loading" role="status">Загружаем товары…</div>
    <div v-else-if="failed" role="alert">
      Не удалось загрузить товары. <Btn @click="load">Повторить</Btn>
    </div>
    <template v-else>
      <ModuleHeader
        label="Витрина салона"
        :title="data.options.title"
        :enabled="data.options.enabled"
        :busy="busy"
        @configure="edit('settings')"
        @toggle="switchModule"
      >
        <template #status>
          {{ published ? 'Товары доступны в меню сайта' : 'Раздел скрыт от посетителей' }}
        </template>
        <template v-if="published">
          В каталоге видны все товары вне архива. Для главной можно собрать отдельную подборку.
        </template>
        <template v-else-if="!data.options.enabled">
          Заполните карточки и включите модуль, чтобы открыть каталог посетителям.
        </template>
        <template v-else>
          Ссылка в меню появится автоматически, когда в каталоге появится хотя бы один товар вне
          архива.
        </template>
        <template #links>
          <RouterLink v-if="published" class="btn" to="/products" target="_blank">
            <Eye :size="17" aria-hidden="true" /> Открыть раздел
          </RouterLink>
          <RouterLink class="btn" to="/admin/blocks?edit=products">
            <House :size="17" aria-hidden="true" /> Блок на главной
          </RouterLink>
        </template>
      </ModuleHeader>
      <div v-if="error && !editor" role="alert" class="flash flash--error">{{ error }}</div>
      <Flash v-if="notice" type="ok">{{ notice }}</Flash>
      <div v-if="data.items.length" class="tools">
        <Btn
          variant="primary"
          :disabled="busy || data.items.length >= MAX_PRODUCTS"
          @click="edit('new')"
        >
          <Plus :size="18" aria-hidden="true" /> Добавить товар
        </Btn>
        <Btn
          v-if="previousOrder"
          :disabled="busy"
          @click="update('/order', { ids: previousOrder }, 'Порядок восстановлен')"
        >
          <Undo2 :size="16" aria-hidden="true" /> Отменить перенос
        </Btn>
        <span class="count">Вне архива · {{ activeCount }}</span>
        <label class="archive-filter">
          <input
            type="checkbox"
            aria-label="Показать архивные"
            v-model="showArchived"
            :disabled="busy"
          />
          Показать архивные <span>{{ archivedCount }}</span>
        </label>
      </div>
      <p v-if="data.items.length >= MAX_PRODUCTS">
        Достигнут лимит в {{ MAX_PRODUCTS }} товаров. Можно изменить карточку или вернуть товар из
        архива.
      </p>
      <input
        v-if="data.items.length > 8"
        type="search"
        v-model="search"
        class="field__input"
        aria-label="Поиск товаров"
        placeholder="Название, бренд, категория или объём"
        :disabled="busy"
      />
      <section v-if="!data.items.length" class="empty">
        <ShoppingBag :size="36" aria-hidden="true" />
        <h2>Что гости заберут с собой?</h2>
        <p>
          Добавьте первый товар, загрузите фото и расскажите, как продолжить салонный уход дома.
        </p>
        <Btn variant="primary" :disabled="busy" @click="edit('new')">
          <Plus :size="18" aria-hidden="true" /> Добавить товар
        </Btn>
      </section>
      <p v-else-if="!filtered.length && search.trim()">
        Ничего не найдено. Измените запрос или проверьте архив.
      </p>
      <p v-else-if="!filtered.length">
        Все товары в архиве. Включите «Показать архивные», чтобы их увидеть.
      </p>
      <div v-else class="list">
        <article
          v-for="(item, index) in filtered"
          :key="item.id"
          class="product-row module-row"
          :class="[dragClasses(item), { archived: item.archived }]"
          @dragover="dragOver($event, item)"
          @drop.prevent="dropOn(item)"
        >
          <OrderControls
            handle-title="Перетащить товар"
            :name="item.title"
            :disabled="busy"
            :first="index === 0"
            :last="index === filtered.length - 1"
            @move="move(item, $event)"
            @dragstart="startDrag($event, item)"
            @dragend="endDrag"
          />
          <div class="photo">
            <img
              v-if="item.imageUrl"
              :src="item.imageUrl.replace('/api/', '/api/admin/')"
              :style="{ objectPosition: item.photoFocus }"
              alt=""
              loading="lazy"
              draggable="false"
            />
            <ShoppingBag v-else :size="25" aria-hidden="true" />
          </div>
          <div class="summary">
            <div class="meta">
              <strong>{{ formatProductPrice(item.price) }}</strong>
              <span v-if="item.archived">В архиве</span>
              <span v-if="item.demo">Демо</span>
              <span v-if="selected.has(item.id)"
                ><House :size="15" aria-hidden="true" /> Выбран для главной</span
              >
            </div>
            <h2>
              <RouterLink
                v-if="published && !item.archived"
                :to="'/products/' + item.id"
                target="_blank"
                title="Открыть товар на сайте"
              >
                {{ item.title }}
                <Eye :size="17" aria-hidden="true" />
              </RouterLink>
              <template v-else>{{ item.title }}</template>
            </h2>
            <p v-if="item.brand || item.category || item.volume || item.badge">
              {{ [item.brand, item.category, item.volume, item.badge].filter(Boolean).join(' · ') }}
            </p>
          </div>
          <div class="actions">
            <Btn :disabled="busy" @click="edit(item)"
              ><Pencil :size="16" aria-hidden="true" /> Редактировать</Btn
            >
            <Btn
              :disabled="busy"
              :variant="item.archived ? 'primary' : 'default'"
              @click="toggleArchive(item)"
            >
              <component
                :is="item.archived ? ArchiveRestore : Archive"
                :size="16"
                aria-hidden="true"
              />
              {{ item.archived ? 'Вернуть из архива' : 'Отправить в архив' }}
            </Btn>
          </div>
        </article>
      </div>
      <ProductEditor
        v-if="editor"
        :editing="editor"
        :options="data.options"
        :categories="categories"
        :busy="busy"
        :error="error"
        @close="
          editor = undefined;
          error = '';
        "
        @save="submit"
        @configure="update('/options', $event, 'Настройки сохранены')"
      />
    </template>
  </div>
</template>

<style scoped src="./module-list.css"></style>

<style scoped>
.meta {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.25rem 0.85rem;
  margin-bottom: 0.35rem;
}
.meta span {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}
.meta strong {
  font-variant-numeric: tabular-nums;
  color: var(--color-link);
}
</style>
