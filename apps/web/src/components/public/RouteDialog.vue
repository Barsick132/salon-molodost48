<script setup lang="ts">
import { BusFront, CarFront, Circle, Footprints, MapPin } from '@lucide/vue';
import { computed, ref } from 'vue';
import { useMeasure } from '@/composables/useMeasurement';

const props = defineProps<{ address: string; destination?: string }>();
const measure = useMeasure();
const dialog = ref<HTMLDialogElement>();
const link = ref<HTMLAnchorElement>();
const start = ref('');
const modes = [
  { value: 'auto', label: 'На авто', icon: CarFront },
  { value: 'pd', label: 'Пешком', icon: Footprints },
  { value: 'mt', label: 'Транспорт', icon: BusFront },
] as const;
const mode = ref<(typeof modes)[number]['value']>('auto');

// Yandex separates waypoints with ~, even after URL decoding. The visitor's
// starting address stays in this dialog and is never passed to analytics.
const waypoint = (text: string) => text.replaceAll('~', ' ').trim();
const route = computed(() => {
  const destination = waypoint(props.destination || props.address);
  const url = new URL('https://yandex.ru/maps/');
  url.searchParams.set('mode', 'routes');
  url.searchParams.set('rtt', mode.value);
  url.searchParams.set('rtext', waypoint(start.value) + '~' + destination);
  return url.href;
});

defineExpose({ open: () => dialog.value?.showModal() });
</script>

<template>
  <dialog ref="dialog" aria-labelledby="route-title" @close="start = ''">
    <h2 id="route-title">Построить маршрут</h2>
    <div role="radiogroup" aria-label="Способ передвижения" class="modes">
      <label v-for="item in modes" :key="item.value">
        <input
          v-model="mode"
          type="radio"
          name="route-mode"
          :value="item.value"
          :aria-label="item.value === 'mt' ? 'Общественный транспорт' : item.label"
        />
        <span><component :is="item.icon" :size="22" aria-hidden="true" />{{ item.label }}</span>
      </label>
    </div>
    <div class="stops">
      <Circle :size="15" aria-hidden="true" />
      <div>
        <label for="route-start">Откуда вы поедете?</label>
        <input
          id="route-start"
          v-model="start"
          type="text"
          maxlength="250"
          autocomplete="off"
          placeholder="Адрес или остановка"
          aria-describedby="route-hint"
          autofocus
          @keydown.enter.prevent="!$event.isComposing && link?.click()"
        />
        <p id="route-hint">Можно выбрать точку отправления в Картах.</p>
      </div>
      <MapPin :size="22" aria-hidden="true" />
      <p><span>Куда</span>{{ address }}</p>
    </div>
    <div class="actions">
      <a
        ref="link"
        class="site-action route-btn"
        :href="route"
        target="_blank"
        rel="noopener noreferrer"
        @click.capture="measure('directions', 'contacts')"
        @click="dialog?.close()"
        >Открыть в Яндекс Картах</a
      >
      <button type="button" @click="dialog?.close()">Отмена</button>
    </div>
  </dialog>
</template>

<style scoped>
dialog {
  width: min(34rem, calc(100% - 2rem));
  max-height: calc(100dvh - 2rem);
  margin: auto;
  padding: clamp(1rem, 4vw, 2.2rem);
  border: none;
  border-top: 4px solid var(--accent);
  color: var(--color-text-primary);
  background: var(--color-surface-1);
  overflow-wrap: anywhere;
  overscroll-behavior: contain;
}
dialog::backdrop {
  background: rgb(0 0 0 / 65%);
}
h2 {
  font: 500 clamp(1.7rem, 6vw, 2.55rem)/1.1 var(--display);
  letter-spacing: -0.035em;
  text-transform: uppercase;
}
.modes {
  display: grid;
  grid-template-columns: 1fr 1fr 1.25fr;
  gap: 0.4rem;
  margin-block: 1.45rem 1.8rem;
}
.modes label {
  position: relative;
  cursor: pointer;
}
.modes input {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: inherit;
}
.modes span {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: 0.35rem;
  height: 100%;
  padding: 0.75rem 0.15rem;
  font-size: 0.875rem;
  font-weight: 650;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.modes label:hover span {
  border-color: var(--color-link);
}
.modes input:checked + span {
  border-color: var(--color-link);
  color: var(--color-link);
  background: var(--color-surface-3);
}
.modes input:focus-visible + span {
  outline: 3px solid var(--color-link);
  outline-offset: 2px;
}
.stops {
  display: grid;
  grid-template-columns: 1.4rem minmax(0, 1fr);
  gap: 1.35rem 0.75rem;
}
.stops svg {
  justify-self: center;
  color: var(--color-link);
}
.stops svg:first-child {
  margin-top: 0.25rem;
}
.stops span,
.stops label,
#route-hint {
  display: block;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.stops > p {
  font-weight: 650;
  font-size: 1.1rem;
}
#route-start {
  width: 100%;
  margin-block: 0.4rem 0.55rem;
  border: none;
  border-bottom: 1px solid var(--color-border-strong);
  border-radius: 0;
  padding-block: 0.65rem;
  background: transparent;
  color: inherit;
}
#route-start::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1.5rem;
  margin-top: 1.75rem;
}
.actions a {
  flex: 1 0 auto;
  max-width: 100%;
  padding-inline: 1rem;
}
.actions button {
  flex: 1 0 5rem;
  white-space: nowrap;
  min-height: 44px;
  font-weight: 600;
}
.actions button:hover {
  color: var(--color-link);
}
</style>
