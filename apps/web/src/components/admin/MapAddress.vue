<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue';
import { ChevronDown, ExternalLink, LocateFixed, Search, MapPin } from '@lucide/vue';
import { destination } from '@/components/map/geometry';
import type { DistrictMap, MapOrigin } from '@molodost/shared';
import { findHouses } from '@/components/map/search';
import { exactHouse, parseCoordinates, type Place } from '@/components/map/geocode';
import { localAddress } from '@/components/map/location';

const props = defineProps<{
  address: string;
  point?: DistrictMap;
  saving: boolean;
  draft?: boolean;
  initialPlaces?: Place[];
}>();
const pending = defineModel<boolean>('pending', { required: true });
const emit = defineEmits<{ locate: [point?: MapOrigin] }>();
const text = ref('');
const busy = ref(false);
const error = ref('');
const results = ref<Place[]>(props.initialPlaces ?? []);
const coords = computed(() => props.point && destination(props.point));
const mapLink = computed(() => {
  const url = new URL('https://yandex.ru/maps/');
  url.searchParams.set('text', coords.value ?? props.address);
  if (coords.value) url.searchParams.set('z', '18');
  return url.href;
});
const controller = new AbortController();
watch([busy, text], () => (pending.value = busy.value || !!text.value.trim()), { immediate: true });
onBeforeUnmount(() => {
  controller.abort();
  pending.value = false;
});

function apply(point?: MapOrigin) {
  error.value = '';
  text.value = '';
  results.value = [];
  emit('locate', point);
}
function manual() {
  const point = parseCoordinates(text.value);
  if (point) apply(point);
  else error.value = 'Укажите широту и долготу через запятую. В дробной части используйте точку.';
}
async function search() {
  if (busy.value) return;
  if (localAddress(props.address)) return apply();
  error.value = '';
  results.value = [];
  busy.value = true;
  try {
    const places = await findHouses(props.address, controller.signal);
    if (controller.signal.aborted) return;
    const point = exactHouse(places);
    if (point) apply(point);
    else if (places.length) results.value = places;
    else
      error.value =
        'Не нашли точный адрес. Проверьте город, улицу и номер дома в «Контактах» или укажите координаты.';
  } catch {
    if (!controller.signal.aborted)
      error.value = 'Поиск сейчас недоступен. Повторите позже или укажите координаты.';
  } finally {
    busy.value = false;
  }
}
</script>
<template>
  <section class="position" aria-label="Положение салона">
    <div class="line">
      <div class="street">
        <MapPin :size="20" aria-hidden="true" /><strong>{{ address }}</strong>
      </div>
      <button type="button" :disabled="saving || busy || !!text.trim()" @click="search">
        <Search :size="18" aria-hidden="true" />{{
          busy ? 'Ищем дом…' : draft ? 'Проверить на карте' : 'Найти по адресу'
        }}
      </button>
    </div>
    <div v-if="coords" class="line address">
      <span role="status">
        <strong>{{ error || results.length ? 'Текущая точка' : 'Координаты определены' }}</strong>
        {{ coords.replace(',', ', ') }}
      </span>
      <a :href="mapLink" target="_blank" rel="noopener noreferrer">
        Открыть в Яндекс Картах <ExternalLink :size="15" aria-hidden="true" />
      </a>
    </div>
    <p v-if="draft" class="field__hint" role="status">
      {{
        point
          ? 'Это предпросмотр. Координаты обновятся на сайте после сохранения контактов.'
          : 'Можно проверить адрес до публикации. При переезде старая метка и подпись сбрасываются.'
      }}
    </p>
    <p v-else-if="!point" class="field__hint" role="status">
      Точная метка не задана. Найдите дом или введите координаты. До сохранения карты маршрут
      строится по адресу из «Контактов».
    </p>
    <div v-if="results.length" class="choices">
      <strong>{{
        results.length === 1 ? 'Проверьте найденную точку' : 'Уточните точку на карте'
      }}</strong>
      <p class="field__hint">Выберите адрес для предпросмотра. Сверьте дом и вход на карте.</p>
      <button
        v-for="place in results"
        :key="place.label + place.origin.lat + ',' + place.origin.lon"
        type="button"
        :disabled="saving || !!text.trim()"
        @click="apply(place.origin)"
      >
        {{ place.label }} · {{ place.origin.lat }}, {{ place.origin.lon }}
      </button>
    </div>
    <details :open="!point && !draft">
      <summary><ChevronDown :size="18" aria-hidden="true" />Указать координаты вручную</summary>
      <div class="line">
        <input
          v-model="text"
          type="text"
          :disabled="busy || saving"
          class="field__input"
          aria-label="Широта и долгота"
          maxlength="64"
          placeholder="Широта, долгота"
          @keydown.enter.prevent="manual"
          @input="error = ''"
        />
        <button type="button" :disabled="busy || saving || !text.trim()" @click="manual">
          <LocateFixed :size="18" aria-hidden="true" />Показать точку
        </button>
      </div>
      <p class="field__hint">Скопируйте пару координат из карт. Сначала широта, затем долгота.</p>
    </details>
    <p v-if="text.trim()" class="field__hint">
      Нажмите «Показать точку» или очистите поле, чтобы сохранить карту.
    </p>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="error && !coords && !text.trim()" class="field__hint">
      Можно
      <a :href="mapLink" target="_blank" rel="noopener noreferrer">найти дом в Яндекс Картах</a> и
      вставить его координаты вручную.
    </p>
    <small
      >Поиск по данным
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer"
        >© OpenStreetMap contributors</a
      ></small
    >
  </section>
</template>
<style scoped>
.position,
.choices {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.6rem;
  min-width: 0;
  overflow-wrap: anywhere;
}
.position {
  border: 1px solid var(--color-border);
  padding: 0.9rem;
  border-radius: var(--radius-md);
}
.line,
.street,
.address a,
button {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.address {
  font-size: 0.9rem;
  font-variant-numeric: tabular-nums;
}
.address strong {
  display: block;
}
.address a {
  min-height: 2.5rem;
}
.line {
  flex-wrap: wrap;
  justify-content: space-between;
}
.street,
input {
  flex: 1 1 13rem;
  min-width: 0;
}
.street svg,
button svg {
  flex: none;
}
button {
  justify-content: center;
  font-weight: 600;
  min-height: 44px;
  border: 1px solid var(--color-border);
  padding: 0.5rem 0.8rem;
  border-radius: var(--radius-md);
  font-size: 0.9rem;
  cursor: pointer;
}
button:disabled {
  opacity: 0.55;
  cursor: default;
}
button:hover:not(:disabled) {
  border-color: var(--color-link);
}
summary,
a {
  color: var(--color-link);
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
summary::-webkit-details-marker {
  display: none;
}
details[open] summary svg {
  transform: rotate(180deg);
}
summary {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  cursor: pointer;
  list-style: none;
  font-size: 0.9rem;
  width: fit-content;
}
details[open] summary {
  margin-bottom: 0.6rem;
}
details p {
  margin-top: 0.4rem;
}
.error {
  color: var(--color-danger);
}
small {
  color: var(--color-text-secondary);
  font-size: 0.78rem;
}
@container (max-width:27rem) {
  .line button {
    width: 100%;
  }
}
</style>
