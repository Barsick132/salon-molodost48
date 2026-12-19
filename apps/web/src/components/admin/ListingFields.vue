<script setup lang="ts">
import { computed, nextTick, ref } from 'vue';
import { Plus, RefreshCw, X } from '@lucide/vue';
import type { ProductBlock, PromotionBlock, PhotoFocus } from '@molodost/shared';
import { Field } from '@/components/ui';
import OrderControls from '@/components/admin/OrderControls.vue';
import { useRowDrag } from '@/composables/useRowDrag';
import { orderedIdsAfterMove } from '@/utils/reorder';

interface ListingChoice {
  id: string;
  title: string;
  imageUrl: string;
  photoFocus: PhotoFocus;
  available: boolean;
  meta: string;
  note?: string;
}
const props = defineProps<{
  rows: ListingChoice[];
  options: { title: string; enabled: boolean };
  section: 'products' | 'promotions';
  limit: number;
  loading: boolean;
  failed: boolean;
}>();
defineEmits<{ refresh: [] }>();
const model = defineModel<PromotionBlock | ProductBlock>({ required: true });
const copy = computed(() =>
  props.section === 'products'
    ? {
        title: 'Товары на главной',
        info: 'Выберите товары для этого блока. В каталоге останутся все товары вне архива.',
        empty: 'Добавьте товары или верните их из архива и обновите список.',
        edit: 'Управлять товарами',
        name: 'товаров',
        drag: 'Перетащить товар',
        missing: 'Товар недоступен',
        link: 'Все товары',
      }
    : {
        title: 'Акции на главной',
        info: 'Отметьте акции для этого блока. На странице акций останутся все действующие предложения.',
        empty: 'Добавьте действующие или запланированные акции в модуле и обновите список.',
        edit: 'Управлять акциями',
        name: 'акций',
        drag: 'Перетащить акцию',
        missing: 'Акция недоступна',
        link: 'Все акции',
      },
);
const query = ref('');
const choices = computed(() => props.rows.filter((row) => row.available));
const matches = computed(() => {
  const search = query.value.trim().toLowerCase();
  if (choices.value.length <= 8 || !search) return choices.value;
  return choices.value.filter((item) =>
    (item.title + ' ' + item.meta).toLowerCase().includes(search),
  );
});
const selected = computed(() =>
  model.value.selection.map((id) => ({ id, item: props.rows.find((item) => item.id === id) })),
);
const full = computed(() => selected.value.length >= props.limit);
function toggle(id: string) {
  const ids = model.value.selection;
  const index = ids.indexOf(id);
  if (index !== -1) ids.splice(index, 1);
  else if (!full.value) ids.push(id);
}
function move(row: { id: string }, target: -1 | 1 | string) {
  const ids = orderedIdsAfterMove(selected.value, row.id, target);
  if (!ids) return;
  const button = document.activeElement;
  model.value.selection = ids;
  // Moving a focused button in the DOM can blur it. Keep keyboard users on the same item.
  if (
    typeof target === 'number' &&
    button instanceof HTMLButtonElement &&
    button.closest('.order-controls')
  ) {
    nextTick(() => {
      if (!button.disabled) button.focus();
      else
        button.parentElement?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
    });
  }
}
const { startDrag, dragOver, dropOn, endDrag, dragClasses } = useRowDrag(move);
</script>

<template>
  <div class="listing-fields">
    <div class="heading">
      <h3>{{ copy.title }}</h3>
      <span role="status">Выбрано {{ selected.length }} из {{ limit }}</span>
    </div>
    <p v-if="!options.enabled" class="note">Модуль выключен. Можно подготовить подборку заранее.</p>
    <p>{{ choices.length ? copy.info : copy.empty }}</p>
    <div class="links">
      <RouterLink :to="'/admin/' + section" target="_blank" rel="noopener">{{
        copy.edit
      }}</RouterLink>
      <button type="button" :disabled="loading" @click="$emit('refresh')">
        <RefreshCw :size="16" aria-hidden="true" />
        {{ loading ? 'Обновляем…' : 'Обновить список' }}
      </button>
    </div>
    <p v-if="failed" role="alert">Не удалось обновить список. Попробуйте ещё раз.</p>
    <input
      v-if="choices.length > 8"
      type="search"
      v-model="query"
      class="field__input"
      placeholder="Поиск по названию или метке"
      :aria-label="'Поиск ' + copy.name"
      @keydown.enter.prevent
    />
    <div v-if="matches.length" class="picker">
      <button
        v-for="item in matches"
        :key="item.id"
        type="button"
        :aria-label="item.title"
        :aria-description="item.meta"
        :aria-pressed="model.selection.includes(item.id)"
        :disabled="full && !model.selection.includes(item.id)"
        @click="toggle(item.id)"
      >
        <img
          v-if="item.imageUrl"
          :src="item.imageUrl.replace('/api/', '/api/admin/')"
          :style="{ objectPosition: item.photoFocus }"
          loading="lazy"
          draggable="false"
          alt=""
        />
        <span class="caption">
          <strong>{{ item.title }}</strong>
          <small>{{ item.meta }}</small>
        </span>
        <span class="marker" aria-hidden="true">
          <template v-if="model.selection.includes(item.id)">{{
            model.selection.indexOf(item.id) + 1
          }}</template>
          <Plus v-else :size="18" />
        </span>
      </button>
    </div>
    <p v-else-if="choices.length">Ничего не найдено.</p>
    <p v-if="!selected.length">Без выбранных {{ copy.name }} блок скрыт.</p>
    <template v-else>
      <h3>Порядок на главной</h3>
      <ol class="sequence" :aria-label="'Порядок ' + copy.name + ' на главной'" aria-live="polite">
        <li
          v-for="(row, i) in selected"
          :key="row.id"
          :class="dragClasses(row)"
          @dragover="dragOver($event, row)"
          @drop.prevent="dropOn(row)"
        >
          <OrderControls
            v-if="selected.length > 1"
            :name="row.item?.title"
            :handle-title="copy.drag"
            :first="i === 0"
            :last="i === selected.length - 1"
            :disabled="loading"
            @move="move(row, $event)"
            @dragstart="startDrag($event, row)"
            @dragend="endDrag"
          />
          <span class="caption">
            <strong>{{ i + 1 }}. {{ row.item?.title || copy.missing }}</strong>
            <small v-if="row.item?.note">{{ row.item.note }}</small>
          </span>
          <button
            class="icon-btn"
            type="button"
            :aria-label="'Убрать из подборки «' + (row.item?.title || i + 1) + '»'"
            title="Убрать из подборки"
            @click="toggle(row.id)"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </li>
      </ol>
    </template>
    <Field label="Заголовок блока" hint="Если оставить пустым, появится название модуля.">
      <input
        class="field__input"
        aria-label="Заголовок блока"
        v-model="model.title"
        maxlength="120"
        :placeholder="options.title"
      />
    </Field>
    <Field label="Описание блока">
      <textarea class="field__input" v-model="model.description" rows="2" maxlength="500" />
    </Field>
    <label class="show-link">
      <input type="checkbox" v-model="model.showLink" /> Ссылка «{{ copy.link }}»
    </label>
  </div>
</template>

<style scoped>
.listing-fields,
.picker {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.7rem;
}
.heading,
.links {
  display: flex;
  gap: 0.2rem 0.8rem;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
}
h3 {
  font-size: 1rem;
}
.heading span,
p,
small {
  color: var(--color-text-secondary);
  font-size: 0.875rem;
}
.note {
  background: var(--color-surface-3);
  padding: 0.75rem;
  border-radius: var(--radius-md);
}
[role='alert'] {
  color: var(--color-danger);
}
.links > *,
.show-link {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  min-height: 2.75rem;
  cursor: pointer;
}
.links > * {
  color: var(--color-link);
  font-size: 0.875rem;
  font-weight: 650;
}
.links > *:hover {
  text-decoration: underline;
}
.picker {
  gap: 0.5rem;
  max-height: 20rem;
  overflow-y: auto;
  padding: 0.25rem;
  margin: -0.25rem;
}
.picker button,
.sequence li {
  display: flex;
  align-items: center;
  text-align: left;
  gap: 0.7rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.7rem;
}
.picker button:hover:enabled {
  border-color: var(--color-border-strong);
}
.picker button[aria-pressed='true'],
.sequence .drop-target {
  border-color: var(--accent);
  background: var(--color-surface-2);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.picker img {
  width: 3rem;
  height: 3rem;
  object-fit: cover;
  border-radius: var(--radius-sm);
}
.caption {
  flex: 1;
  overflow-wrap: anywhere;
}
small {
  display: block;
  margin-top: 0.2rem;
}
.marker {
  display: grid;
  place-items: center;
  width: 1.75rem;
  aspect-ratio: 1;
  border-radius: 50%;
  font-weight: 700;
  border: 1px solid var(--color-border);
}
[aria-pressed='true'] .marker {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
}
button:disabled,
.sequence .is-dragging {
  opacity: 0.55;
}
.sequence li {
  padding: 0.25rem;
  border-color: transparent;
  border-bottom-color: var(--color-border);
  border-radius: 0;
}
.sequence button {
  width: 44px;
  height: 44px;
}
.show-link input {
  width: 20px;
  height: 20px;
}
</style>
