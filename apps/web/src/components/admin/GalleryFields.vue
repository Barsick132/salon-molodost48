<script setup lang="ts">
import { computed, ref } from 'vue';
import { ArrowDown, ArrowUp, X } from '@lucide/vue';
import { MAX_SELECTION, type Gallery, type GalleryBlock } from '@molodost/shared';
import { activeWorks, isVideo } from '@/utils/gallery';
import WorkThumb from '@/components/public/WorkThumb.vue';
import { Field, NativeSelect } from '@/components/ui';
const props = defineProps<{ gallery: Gallery }>();
const model = defineModel<GalleryBlock>({ required: true });
const layoutOptions = {
  mosaic: { label: 'Мозаика', hint: 'Крупный первый кадр и детали рядом' },
  grid: { label: 'Сетка', hint: 'Равные карточки для сравнения работ' },
  carousel: { label: 'Карусель', hint: 'Лента со свайпом и прокруткой' },
};
const query = ref('');
const visible = computed(() => activeWorks(props.gallery.items));
const available = computed(() =>
  visible.value.filter((item) =>
    (item.title + ' ' + item.description + ' ' + item.alt)
      .toLowerCase()
      .includes(query.value.toLowerCase().trim()),
  ),
);
const selected = computed(() =>
  model.value.selection.map((id) => props.gallery.items.find((item) => item.id === id)),
);
function toggle(id: string) {
  const index = model.value.selection.indexOf(id);
  if (index >= 0) model.value.selection.splice(index, 1);
  else if (model.value.selection.length < MAX_SELECTION) model.value.selection.push(id);
}
function move(from: number, to: number) {
  const ids = model.value.selection;
  if (!ids[to]) return;
  ids.splice(to, 0, ...ids.splice(from, 1));
}
</script>
<template>
  <div class="gallery-fields">
    <p v-if="!gallery.options.enabled || !visible.length" class="note">
      {{ !gallery.options.enabled ? 'Модуль выключен.' : 'В галерее нет активных работ.' }}
      Подборку можно настроить заранее.
      <RouterLink to="/admin/gallery" target="_blank">Управлять галереей</RouterLink>
    </p>
    <Field label="Заголовок блока" hint="Оставьте пустым, чтобы использовать название модуля.">
      <input
        class="field__input"
        v-model="model.title"
        maxlength="120"
        :placeholder="gallery.options.title"
      />
    </Field>
    <Field label="Описание блока">
      <textarea class="field__input" v-model="model.description" rows="2" maxlength="500" />
    </Field>
    <h3>Вид подборки</h3>
    <div class="variants">
      <button
        v-for="(option, id) in layoutOptions"
        :key="id"
        type="button"
        :aria-pressed="model.layout === id"
        @click="model.layout = id"
      >
        <svg viewBox="0 0 72 42" fill="currentColor" aria-hidden="true">
          <path
            v-if="id === 'mosaic'"
            d="M2 2h32v38H2zM38 2h14v17H38zM56 2h14v17H56zM38 23h14v17H38zM56 23h14v17H56z"
          />
          <path
            v-else-if="id === 'grid'"
            d="M2 2h20v17H2zM26 2h20v17H26zM50 2h20v17H50zM2 23h20v17H2zM26 23h20v17H26zM50 23h20v17H50z"
          />
          <path v-else d="M2 2h25v33H2zM31 2h25v33H31zM60 2h10v33H60zM2 39h24v2H2z" />
        </svg>
        {{ option.label }}
      </button>
    </div>
    <p>{{ layoutOptions[model.layout].hint }}</p>
    <h3>Какие работы показать</h3>
    <div class="sources">
      <button
        type="button"
        :aria-pressed="model.source === 'latest'"
        @click="model.source = 'latest'"
      >
        Последние
      </button>
      <button
        type="button"
        :aria-pressed="model.source === 'manual'"
        @click="model.source = 'manual'"
      >
        Выбрать вручную
      </button>
    </div>
    <template v-if="model.source === 'latest'">
      <div class="split">
        <Field label="Материалы">
          <NativeSelect v-model="model.kind">
            <option value="all">Фото и видео</option>
            <option value="photo">Только фото</option>
            <option value="video">Только видео</option>
          </NativeSelect>
        </Field>
        <Field label="Количество"
          ><input
            class="field__input"
            v-model.number="model.count"
            type="number"
            required
            min="1"
            :max="MAX_SELECTION"
            step="1"
        /></Field>
      </div>
      <p>От 1 до {{ MAX_SELECTION }} работ по дате публикации. Новые появятся автоматически.</p>
    </template>
    <template v-else>
      <p>
        Выбрано {{ selected.length }} из {{ MAX_SELECTION }}. Первый кадр станет главным в мозаике.
      </p>
      <ul v-if="selected.length" class="sequence">
        <li v-for="(item, i) in selected" :key="model.selection[i]">
          <WorkThumb v-if="item && !item.deletionPending" :item="item" admin />
          <span
            >{{ item ? item.title || (isVideo(item) ? 'Видео' : 'Фото') + ' ' + (i + 1) : 'Удалено'
            }}<small v-if="item?.deletionPending">Удаление начато</small
            ><small v-else-if="item?.archived">В архиве · место сохранено</small></span
          >
          <button
            type="button"
            aria-label="Раньше"
            title="Раньше"
            :disabled="!i"
            @click="move(i, i - 1)"
          >
            <ArrowUp :size="18" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Позже"
            title="Позже"
            :disabled="i === selected.length - 1"
            @click="move(i, i + 1)"
          >
            <ArrowDown :size="18" aria-hidden="true" />
          </button>
          <button
            type="button"
            aria-label="Убрать из подборки"
            title="Убрать из подборки"
            @click="model.selection.splice(i, 1)"
          >
            <X :size="18" aria-hidden="true" />
          </button>
        </li>
      </ul>
      <input
        v-if="visible.length > 8"
        type="search"
        v-model="query"
        class="field__input"
        placeholder="Поиск по подписям"
        aria-label="Поиск работ"
      />
      <div v-if="available.length" class="picker">
        <button
          type="button"
          v-for="(item, i) in available"
          :key="item.id"
          :aria-label="item.title || (isVideo(item) ? 'Видео ' : 'Фото ') + (i + 1)"
          :aria-pressed="model.selection.includes(item.id)"
          :disabled="!model.selection.includes(item.id) && selected.length >= MAX_SELECTION"
          @click="toggle(item.id)"
        >
          <WorkThumb :item="item" admin />
          <span v-if="model.selection.includes(item.id)">{{
            model.selection.indexOf(item.id) + 1
          }}</span>
        </button>
      </div>
      <p v-else>
        {{ visible.length ? 'Ничего не найдено.' : 'Загрузите работы или верните их из архива.' }}
      </p>
    </template>
    <h3>Подписи и ссылка</h3>
    <label><input type="checkbox" v-model="model.showTitles" /> Названия работ</label>
    <label><input type="checkbox" v-model="model.showDescriptions" /> Описания работ</label>
    <label><input type="checkbox" v-model="model.showLink" /> Ссылка «Смотреть все»</label>
  </div>
</template>
<style scoped>
.gallery-fields {
  display: grid;
  gap: 0.8rem;
  grid-template-columns: minmax(0, 1fr);
}
h3 {
  margin-top: 0.65rem;
  font-size: 1rem;
}
p {
  font-size: 0.9rem;
  color: var(--color-text-secondary);
}
.note {
  padding: 0.85rem;
  background: var(--color-surface-3);
  border-radius: 0.55rem;
}
.note a {
  color: var(--color-link);
  font-weight: 650;
  text-decoration: underline;
}
.variants,
.sources,
.split {
  display: grid;
  gap: 0.5rem;
  grid-template-columns: repeat(3, minmax(0, 1fr));
}
.sources {
  grid-template-columns: 1fr 1.2fr;
}
.split {
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
}
.variants button,
.sources button {
  display: grid;
  place-items: center;
  gap: 0.5rem;
  min-height: 44px;
  padding: 0.65rem 0.25rem;
  border-radius: 0.65rem;
  border: 1px solid var(--color-border);
  font-size: 0.9rem;
  font-weight: 650;
}
.variants button svg {
  width: 75%;
  max-width: 85px;
  opacity: 0.55;
}
.variants [aria-pressed='true'],
.sources [aria-pressed='true'] {
  background: var(--color-surface-3);
  color: var(--color-link);
  border-color: var(--accent);
  box-shadow: inset 0 0 0 1px var(--accent);
}
.gallery-fields > label:not(.field) {
  display: flex;
  gap: 0.6rem;
  align-items: center;
  min-height: 30px;
  cursor: pointer;
}
input[type='checkbox'] {
  width: 20px;
  height: 20px;
  accent-color: var(--accent);
}
.picker {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.6rem;
  max-height: 22rem;
  padding: 0.35rem;
  overflow: auto;
}
.picker button {
  aspect-ratio: 1;
  position: relative;
  overflow: hidden;
  border-radius: 0.45rem;
}
.picker button > .work-thumb {
  position: absolute;
  inset: 0;
}
.picker button[aria-pressed='true'] {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}
.picker button span {
  position: absolute;
  top: 0.25rem;
  right: 0.25rem;
  width: 1.6rem;
  line-height: 1.6rem;
  border-radius: 50%;
  color: var(--on-accent);
  background: var(--accent);
  font-weight: 650;
  font-size: 0.85rem;
}
button:disabled {
  opacity: 0.35;
}
.sequence li {
  display: flex;
  gap: 0.35rem;
  align-items: center;
  padding: 0.45rem 0;
  border-bottom: 1px solid var(--color-border);
}
.sequence li > .work-thumb {
  width: 46px;
  height: 46px;
  flex: none;
  border-radius: 0.4rem;
}
.sequence li > span:not(.work-thumb) {
  flex: 1;
  overflow-wrap: anywhere;
  font-size: 0.9rem;
}
small {
  display: block;
  color: var(--color-warning);
}
.sequence button {
  display: grid;
  place-items: center;
  flex: none;
  width: 44px;
  height: 44px;
  border-radius: var(--radius-sm);
}
.sequence button:hover:enabled {
  background: var(--color-surface-3);
}
</style>
