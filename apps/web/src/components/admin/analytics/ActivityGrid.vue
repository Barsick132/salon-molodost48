<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue';
import type { MetricHour } from '@/types/analytics';
import { count, hourName, formatRate, percent, weekdays } from '@/utils/analyticsReport';

const props = defineProps<{ items: MetricHour[] }>();
const hours = Array.from({ length: 24 }, (_, index) => index);
const indexFor = (slot: MetricHour) => (slot.weekday - 1) * 24 + slot.hour;
const slots = computed(() => {
  const byHour = new Map(props.items.map((slot) => [indexFor(slot), slot]));
  return weekdays.flatMap((_, day) =>
    hours.map(
      (hour) =>
        byHour.get(day * 24 + hour) ?? {
          weekday: day + 1,
          hour,
          visits: 0,
          views: 0,
          clicks: 0,
          converted: 0,
        },
    ),
  );
});
const busiest = computed(() =>
  props.items.reduce<MetricHour | undefined>(
    (top, slot) => (!top || slot.visits > top.visits ? slot : top),
    undefined,
  ),
);
const index = ref(0);
watch(
  busiest,
  (slot) => {
    index.value = slot ? indexFor(slot) : 0;
  },
  { immediate: true },
);
const current = computed(() => slots.value[index.value]);
const grid = ref<HTMLElement>();
function keyboard(event: KeyboardEvent) {
  if (!grid.value || !current.value) return;
  const transposed = Number(getComputedStyle(grid.value).getPropertyValue('--transposed')) === 1;
  const across = transposed ? 24 : 1;
  const down = transposed ? 1 : 24;
  const column = transposed ? current.value.weekday - 1 : current.value.hour;
  const n = transposed ? 7 : 24;
  const steps: Record<string, number> = {
    ArrowLeft: column === 0 ? 0 : -across,
    ArrowRight: column === n - 1 ? 0 : across,
    ArrowUp: -down,
    ArrowDown: down,
    Home: -column * across,
    End: (n - 1 - column) * across,
  };
  const step = steps[event.key];
  if (step === undefined) return;
  event.preventDefault();
  const next = index.value + step;
  if (next < 0 || next >= slots.value.length) return;
  index.value = next;
  nextTick(() => grid.value?.querySelector<HTMLButtonElement>('button[tabindex="0"]')?.focus());
}
</script>

<template>
  <template v-if="busiest && current">
    <p class="peak">
      Пик посещаемости · <strong>{{ hourName(busiest) }}</strong> · визитов
      {{ count(busiest.visits) }}
    </p>
    <div class="selection">
      <div class="readout" role="status">
        <strong>{{ hourName(current) }}</strong>
        <span>Визиты {{ count(current.visits) }}</span>
        <span>Просмотры {{ count(current.views) }}</span>
        <span>Клики {{ count(current.clicks) }}</span>
        <span>Конверсия {{ formatRate(percent(current.converted, current.visits)) }}</span>
      </div>
      <div class="weekday-header" aria-hidden="true">
        <span v-for="day in weekdays" :key="day">{{ day }}</span>
      </div>
    </div>
    <div
      ref="grid"
      class="hours"
      role="group"
      aria-label="Визиты по дням недели и часам"
      @keydown="keyboard"
    >
      <span
        v-for="hour in hours"
        :key="hour"
        aria-hidden="true"
        class="hour"
        :style="{ '--hour': hour + 2 }"
        >{{ String(hour).padStart(2, '0') }}</span
      >
      <span
        v-for="(day, i) in weekdays"
        :key="day"
        aria-hidden="true"
        class="day"
        :style="{ '--day': i + 2 }"
        >{{ day }}</span
      >
      <button
        v-for="(slot, i) in slots"
        :key="i"
        type="button"
        :aria-label="hourName(slot) + ' · визиты ' + count(slot.visits)"
        :aria-pressed="i === index"
        :tabindex="i === index ? 0 : -1"
        :style="{
          '--day': slot.weekday + 1,
          '--hour': slot.hour + 2,
          '--strength': slot.visits ? 15 + (85 * slot.visits) / busiest.visits + '%' : '0%',
        }"
        @click="index = i"
        @focus="index = i"
      />
    </div>
    <div class="legend">Меньше визитов <i aria-hidden="true"></i> Больше</div>
  </template>
  <p v-else role="status">За этот период визитов пока нет.</p>
</template>

<style scoped>
.peak {
  margin: 0.9rem 0;
}
.weekday-header {
  display: none;
}
.readout,
.legend {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.45rem 1.25rem;
  font-size: 0.9rem;
}
.readout {
  background: var(--color-surface-2);
  border-radius: var(--radius-md);
  padding: 1rem;
}
.readout strong {
  color: var(--color-link);
}
.hours {
  margin-top: 1rem;
  display: grid;
  grid-template-columns: 2rem repeat(24, minmax(0, 1fr));
  grid-template-rows: 1.5rem repeat(7, minmax(2rem, 1fr));
  gap: 0.25rem;
  align-items: stretch;
  justify-items: stretch;
}
.day,
.hour {
  display: grid;
  place-items: center;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.day {
  grid-area: var(--day) / 1;
}
.hour {
  grid-area: 1 / var(--hour);
}
button {
  grid-area: var(--day) / var(--hour);
  background: color-mix(in srgb, var(--color-link) var(--strength), var(--color-surface-2));
  border-radius: 0.3rem;
}
button:hover,
button[aria-pressed='true'] {
  outline: 2px solid var(--color-text-primary);
  outline-offset: 1px;
}
button:focus-visible {
  outline: 3px solid var(--color-link);
}
.legend {
  color: var(--color-text-muted);
  gap: 0.6rem;
  margin-top: 1rem;
  justify-content: flex-end;
}
i {
  background: linear-gradient(to right, var(--color-surface-2), var(--color-link));
  width: 5rem;
  height: 0.75rem;
  border-radius: 0.2rem;
}
@container (max-width:45rem) {
  .selection {
    position: sticky;
    top: 3.5rem;
    z-index: 1;
    background: var(--color-surface-1);
    box-shadow: var(--shadow-sm);
  }
  .readout {
    gap: 0.35rem 1rem;
  }
  .weekday-header {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
    gap: 0.25rem;
    padding: 0.5rem 0 0.5rem 1.75rem;
    font-size: 0.875rem;
    text-align: center;
  }
  .hours {
    --transposed: 1;
    margin-top: 0;
    grid-template-columns: 1.5rem repeat(7, minmax(0, 1fr));
    grid-template-rows: 0 repeat(24, 2rem);
  }
  .day {
    display: none;
  }
  .hour {
    grid-area: var(--hour) / 1;
  }
  button {
    grid-area: var(--hour) / var(--day);
    scroll-margin-top: 14rem;
  }
}
</style>
