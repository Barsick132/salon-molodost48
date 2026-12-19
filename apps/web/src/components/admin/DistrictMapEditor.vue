<script setup lang="ts">
import { computed, ref } from 'vue';
import { ImagePlus, MapPin, MapPinPlus, RotateCcw, Scissors, Store } from '@lucide/vue';
import { type DistrictMap, DistrictPin, type MapOrigin } from '@molodost/shared';
import { ImageUploader } from '@/components/ui';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import SalonMap from '@/components/map/SalonMap.vue';
import { type Point, destination } from '@/components/map/geometry';
import type { Place } from '@/components/map/geocode';
import MapAddress from './MapAddress.vue';
import { matchesAddress } from '@/components/map/location';

defineProps<{ saving: boolean; initialPlaces?: Place[] }>();
const pending = defineModel<boolean>('pending', { required: true });
const config = defineModel<DistrictMap>({ required: true });
const uploading = defineModel<boolean>('uploading', { required: true });
const site = useSiteStore();
const picking = ref(false);
const previewMap = ref<InstanceType<typeof SalonMap>>();
const error = ref('');
const markers = [
  { id: 'logo', name: 'Логотип', icon: Store },
  { id: 'pin', name: 'Метка', icon: MapPin },
  { id: 'scissors', name: 'Ножницы', icon: Scissors },
  { id: 'image', name: 'Своя иконка', icon: ImagePlus },
] as const;
const outside = () => {
  error.value = 'Выберите точку ближе к дому или укажите новые координаты.';
};
const located = computed(() => matchesAddress(config.value, site.settings.contact.address));
function locate(origin?: MapOrigin) {
  config.value = { ...config.value, origin, x: 0, y: 0 };
  picking.value = false;
  error.value = '';
  previewMap.value?.reset();
}
const coords = computed(() => destination(config.value).replace(',', ', '));
function place(pin: Point) {
  config.value = { ...config.value, ...pin };
  picking.value = false;
  error.value = '';
}
function nudge(e: KeyboardEvent) {
  if (!picking.value || pending.value) return;
  const step = e.shiftKey ? 10 : 1;
  const d: Record<string, number[]> = {
    ArrowUp: [0, -step],
    ArrowDown: [0, step],
    ArrowLeft: [-step, 0],
    ArrowRight: [step, 0],
  };
  if (e.key === 'Escape') {
    picking.value = false;
    return;
  }
  const motion = d[e.key];
  if (!motion) return;
  e.preventDefault();
  const point = DistrictPin.safeParse({
    x: config.value.x + motion[0]!,
    y: config.value.y + motion[1]!,
  });
  if (point.success) {
    Object.assign(config.value, point.data);
    error.value = '';
  } else outside();
}
async function upload(file: File) {
  if (uploading.value) return;
  uploading.value = true;
  error.value = '';
  try {
    const body = new FormData();
    body.append('file', file);
    const data = await api<{ url: string }>('/admin/media', { method: 'POST', body });
    config.value.imageUrl = data.url;
  } catch (e) {
    error.value = e instanceof ApiError ? e.message : 'Не удалось загрузить иконку.';
  } finally {
    uploading.value = false;
  }
}
</script>
<template>
  <div class="district-editor">
    <MapAddress
      :address="site.settings.contact.address"
      :located="located"
      :initial-places="initialPlaces"
      :saving="saving"
      v-model:pending="pending"
      @locate="locate"
    />
    <div role="group" aria-label="Иконка салона" class="markers">
      <button
        v-for="item in markers"
        :key="item.id"
        type="button"
        :aria-pressed="item.id === config.marker"
        :disabled="uploading"
        @click="
          config.marker = item.id;
          error = '';
        "
      >
        <img
          v-if="item.id === 'logo' && site.settings.logoUrl"
          :src="site.settings.logoUrl"
          alt=""
        />
        <component v-else :is="item.icon" :size="18" aria-hidden="true" />
        {{ item.name }}
      </button>
    </div>
    <ImageUploader
      v-if="config.marker === 'image'"
      label="Иконка на карте"
      :model-value="config.imageUrl"
      :uploading="uploading"
      square
      @file="upload"
      @clear="config.imageUrl = ''"
    />
    <p v-else-if="config.marker === 'logo' && !site.settings.logoUrl" class="field__hint">
      Загрузите логотип в разделе «Бренд». До этого гости увидят стандартную метку.
    </p>
    <div v-if="located" class="tools">
      <button
        type="button"
        :disabled="pending"
        :aria-pressed="picking"
        @click="
          picking = !picking;
          error = '';
        "
        @keydown="nudge"
      >
        <MapPinPlus :size="18" aria-hidden="true" />{{
          picking ? 'Завершить перенос' : 'Переместить метку'
        }}
      </button>
      <button
        type="button"
        :disabled="pending"
        @click="
          place({ x: 0, y: 0 });
          config.level = 2;
          previewMap?.reset();
        "
      >
        <RotateCcw :size="17" aria-hidden="true" />К исходной точке
      </button>
    </div>
    <p v-if="error" role="alert" class="error">{{ error }}</p>
    <p v-if="picking" role="status">
      Нажмите на нужное место. Стрелки на кнопке переноса сдвигают метку на метр, с Shift — на
      десять.
    </p>
    <template v-if="located">
      <div class="preview">
        <SalonMap
          ref="previewMap"
          :config="config"
          :brand="site.settings.brand.name"
          :logo="site.settings.logoUrl"
          preview
          :picking="picking && !pending"
          @place="place"
          @outside="outside"
          @zoom="config.level = $event"
        />
      </div>
      <div class="address">
        <span>{{ site.settings.contact.address }}</span>
        <span>{{ coords }}</span>
      </div>
      <p class="field__hint">
        Масштаб меняется кнопками на схеме. Сохраните карту, чтобы гости увидели изменения.
      </p>
    </template>
  </div>
</template>

<style scoped>
.district-editor {
  container-type: inline-size;
  display: grid;
  gap: 0.85rem;
  grid-template-columns: minmax(0, 1fr);
  grid-column: 1/-1;
  min-width: 0;
}
.markers,
.tools,
.address {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
  align-items: center;
}
.markers button,
.tools button {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  border: 1px solid var(--color-border);
  padding: 0.55rem 0.84rem;
  border-radius: var(--radius-md);
  min-height: 44px;
  font-size: 0.9rem;
  font-weight: 600;
  justify-content: center;
}
.markers button:hover,
.tools button:hover {
  border-color: var(--color-link);
}
button[aria-pressed='true'] {
  background: var(--color-accent);
  color: var(--on-accent);
  border-color: var(--color-accent);
}
.markers img {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  object-fit: contain;
  background: var(--color-surface-1);
}
.preview {
  height: clamp(23rem, 38vw, 30rem);
  overflow: hidden;
  border-radius: var(--radius-md);
  border: 1px solid var(--color-border);
}
.preview :deep(.salon-map) {
  min-height: 0;
}
.error {
  color: var(--color-danger);
}
.address {
  justify-content: space-between;
  overflow-wrap: anywhere;
  font-size: 0.92rem;
  font-weight: 600;
}
.address span + span {
  color: var(--color-text-secondary);
  font-size: 0.875rem;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
</style>
