<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import type { MetricPoint } from '@/types/analytics';
import {
  count,
  dateRange,
  metricNames,
  metricText,
  valueFor,
  type Metric,
} from '@/utils/analyticsReport';

const props = defineProps<{ series: MetricPoint[]; metric: Metric }>();
const index = ref(0);
const last = computed(() => props.series.length - 1);
watch(
  () => props.series,
  () => {
    index.value = last.value;
  },
  { immediate: true },
);
const hourly = computed(() => props.series[0]?.label.includes(':'));
const selected = computed(() => props.series[index.value]);
const value = computed(() => {
  const item = selected.value;
  if (!item) return '';
  return (
    (hourly.value ? item.label : dateRange(item.label)) + ' · ' + metricText(item, props.metric)
  );
});
const values = computed(() => props.series.map((row) => valueFor(row, props.metric)));
const limit = computed(() => {
  if (props.metric === 'conversion') return 100;
  const max = Math.max(2, ...values.value.map((n) => n ?? 0));
  const step = 2 * 10 ** Math.max(0, Math.floor(Math.log10(max)) - 1);
  return Math.ceil(max / step) * step;
});
const ticks = computed(() => {
  const n = Math.min(5, props.series.length);
  return Array.from({ length: n }, (_, i) => {
    const k = n === 1 ? 0 : Math.round((i * last.value) / (n - 1));
    const label = props.series[k]!.label;
    return hourly.value ? label : label.slice(8) + '.' + label.slice(5, 7);
  });
});
function point(event: PointerEvent) {
  if (event.pointerType !== 'mouse' && event.type !== 'pointerdown') return;
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  const k = Math.floor(((event.clientX - box.left) / box.width) * props.series.length);
  index.value = Math.max(0, Math.min(last.value, k));
}
</script>

<template>
  <section class="chart">
    <header>
      <h2>
        {{ metric === 'bookings' ? 'Визиты с переходом к записи' : metricNames[metric] }}
        {{ hourly ? 'по часам' : 'по дням' }}
      </h2>
      <strong>{{ value }}</strong>
    </header>
    <div class="graph">
      <div class="scale" aria-hidden="true">
        <span v-for="tick in [limit, limit / 2, 0]" :key="tick"
          >{{ count(tick) }}{{ metric === 'conversion' ? '%' : '' }}</span
        >
      </div>
      <div class="plot" @pointermove="point" @pointerdown="point">
        <div class="bars" aria-hidden="true">
          <div v-for="(n, i) in values" :key="i" class="slot" :class="{ current: i === index }">
            <div v-if="n" class="bar" :style="{ height: (100 * n) / limit + '%' }" />
          </div>
        </div>
        <input
          v-model.number="index"
          type="range"
          :min="0"
          :max="last"
          :disabled="!last"
          aria-label="Точка графика"
          :aria-valuetext="value"
        />
      </div>
      <div class="ticks" :class="{ few: ticks.length <= 3 }" aria-hidden="true">
        <span v-for="tick in ticks" :key="tick">{{ tick }}</span>
      </div>
    </div>
  </section>
</template>

<style scoped>
.chart {
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
}
header,
.ticks {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.4rem 1rem;
  justify-content: space-between;
}
header strong {
  font-size: 0.94rem;
  color: var(--color-link);
}
.graph {
  flex: 1;
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  grid-template-rows: minmax(10rem, 1fr) auto;
  padding-top: 0.6rem;
  gap: 0.7rem;
  font-size: 0.875rem;
  line-height: 1.15;
  color: var(--color-text-muted);
}
.scale {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  justify-content: space-between;
  margin-block: -0.575em;
}
.plot {
  position: relative;
  border-block: 1px solid var(--color-border);
}
.plot::before {
  content: '';
  position: absolute;
  inset: 50% 0 auto;
  border-top: 1px dashed var(--color-border);
}
.bars {
  position: absolute;
  inset: 0;
  display: flex;
}
.slot {
  flex: 1;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}
.slot.current {
  background: var(--color-accent-glow);
}
.bar {
  width: 76%;
  max-width: 3.5rem;
  min-height: 2px;
  border-radius: 0.3rem 0.3rem 0 0;
  background: color-mix(in srgb, var(--color-link) 58%, transparent);
}
.current .bar {
  background: var(--color-link);
}
input {
  cursor: crosshair;
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
}
.plot:has(:focus-visible) {
  outline: 2px solid var(--color-link);
  outline-offset: 4px;
}
.ticks {
  grid-column: 2;
  flex-wrap: nowrap;
  padding-top: 0.2rem;
  gap: 0.25rem;
}
.ticks span:only-child {
  margin: auto;
}
@container (max-width:23rem) {
  .ticks:not(.few) span:nth-child(even):not(:last-child) {
    display: none;
  }
}
</style>
