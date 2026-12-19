<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useElementSize } from '@vueuse/core';
import { BusFront, LocateFixed, Minus, Plus, Scissors, MapPin, Navigation } from '@lucide/vue';
import { DistrictPin, type DistrictMap } from '@molodost/shared';
import { type Point, viewport, scales, streets } from './geometry';
import district from './lipetsk.json';

const props = defineProps<{
  config: DistrictMap;
  brand: string;
  logo?: string | null;
  preview?: boolean;
  picking?: boolean;
}>();
const emit = defineEmits<{
  route: [];
  place: [point: Point];
  zoom: [level: number];
  outside: [];
}>();
const frame = ref<HTMLElement>();
const { width, height } = useElementSize(frame, { width: 560, height: 460 });
const level = ref(props.config.level);
const center = ref<Point>({ x: props.config.x, y: props.config.y });
const canvas = computed(() => viewport(width.value, height.value, level.value, center.value));
const pin = computed(() => canvas.value.screen(props.config));
const image = computed(() =>
  props.config.marker === 'image'
    ? props.config.imageUrl
    : props.config.marker === 'logo'
      ? props.logo
      : '',
);
const broken = ref(false);
watch(image, () => {
  broken.value = false;
});
function reset() {
  center.value = { x: props.config.x, y: props.config.y };
  level.value = props.config.level;
}
watch([() => props.config.x, () => props.config.y], reset);
watch(
  () => props.config.level,
  (value) => {
    level.value = value;
  },
);
defineExpose({ reset });
function zoom(by: number) {
  const next = level.value + by;
  if (next < 0 || next >= scales.length) return;
  level.value = next;
  if (props.preview) emit('zoom', next);
}

function move(x: number, y: number) {
  center.value = canvas.value.point(width.value / 2 + x, height.value / 2 + y);
}
function keys(event: KeyboardEvent) {
  const delta: Record<string, [number, number]> = {
    ArrowLeft: [-65, 0],
    ArrowRight: [65, 0],
    ArrowUp: [0, -65],
    ArrowDown: [0, 65],
  };
  const shift = delta[event.key];
  if (shift) move(...shift);
  else if (event.key === '+') zoom(1);
  else if (event.key === '-') zoom(-1);
  else if (event.key === 'Home') reset();
  else return;
  event.preventDefault();
}

let drag: { id: number; x: number; y: number; moved: boolean; cx: number; cy: number } | undefined;
function start(event: PointerEvent) {
  const layer = event.currentTarget as HTMLElement;
  if (!event.isPrimary || event.button !== 0) return;
  layer.setPointerCapture(event.pointerId);
  const origin = canvas.value.point(width.value / 2, height.value / 2);
  drag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    moved: false,
    cx: origin.x,
    cy: origin.y,
  };
}
function pan(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return;
  const dx = event.clientX - drag.x,
    dy = event.clientY - drag.y;
  if (!drag.moved && Math.hypot(dx, dy) < 5) return;
  drag.moved = true;
  center.value = { x: drag.cx - dx / canvas.value.ratio, y: drag.cy - dy / canvas.value.ratio };
}
function release(event: PointerEvent) {
  if (!drag || event.pointerId !== drag.id) return;
  const pick = props.picking && !drag.moved;
  drag = undefined;
  if (!pick) return;
  const rect = frame.value!.getBoundingClientRect();
  const next = canvas.value.point(event.clientX - rect.left, event.clientY - rect.top);
  if (DistrictPin.safeParse(next).success) emit('place', next);
  else emit('outside');
}
const labels = computed(() => {
  const shown = new Set<string>();
  const placed = [{ ...pin.value, w: 34, h: 40, y: pin.value.y - 30 }];
  return streets.flatMap(([name, x, y, angle], index) => {
    const at = canvas.value.screen({ x, y });
    const radians = (angle * Math.PI) / 180;
    const length = name.length * 3.75 + 2;
    const w = Math.abs(Math.cos(radians)) * length + 6,
      h = Math.abs(Math.sin(radians)) * length + 7;
    if (
      shown.has(name) ||
      at.x < w ||
      at.x > width.value - w ||
      at.y < h ||
      at.y > height.value - h - 18 ||
      (at.x + w > width.value - 64 && at.y - h < 157) ||
      (at.x - w < 235 && at.y + h > height.value - 96) ||
      placed.some((p) => Math.abs(at.x - p.x) < p.w + w && Math.abs(at.y - p.y) < p.h + h)
    )
      return [];
    shown.add(name);
    placed.push({ ...at, w, h });
    return [
      { name, index, transform: 'translate(' + at.x + ' ' + at.y + ') rotate(' + angle + ')' },
    ];
  });
});
const stops = computed(() =>
  district.stops.flatMap(([x, y], id) => {
    const pos = canvas.value.screen({ x: x!, y: y! });
    if (
      pos.x < 16 ||
      pos.x > width.value - 16 ||
      pos.y < 16 ||
      pos.y > height.value - 24 ||
      Math.hypot(pin.value.x - pos.x, pin.value.y - pos.y) < 52
    )
      return [];
    return [{ ...pos, id }];
  }),
);
const measure = computed(() =>
  canvas.value.ratio > 1.65 ? 25 : canvas.value.ratio > 0.8 ? 50 : 100,
);
const pointStyle = (point: Point) => ({ left: point.x + 'px', top: point.y + 'px' });
</script>

<template>
  <section class="salon-map" ref="frame" :aria-label="'Схема проезда. ' + config.address">
    <div
      class="paper"
      :class="{ picking }"
      tabindex="0"
      role="group"
      aria-label="Карта квартала. Стрелки двигают карту, плюс и минус меняют масштаб, Home возвращает к салону."
      @keydown="keys"
      @pointerdown="start"
      @pointermove="pan"
      @pointerup="release"
      @pointercancel="drag = undefined"
      @lostpointercapture="drag = undefined"
    >
      <svg v-if="width && height" :viewBox="canvas.box" aria-hidden="true">
        <path class="parks" :d="district.parks" />
        <path class="water" :d="district.water" />
        <g fill="none" stroke-linejoin="round" stroke-linecap="round">
          <path :d="district.paths" class="paths" stroke-width="1.8" />
          <path :d="district.lanes" class="lanes" stroke-width="3.7" />
          <path :d="district.streets" class="edge" stroke-width="13" />
          <path :d="district.arteries" class="edge" stroke-width="21" />
          <path :d="district.streets" class="road" stroke-width="11" />
          <path :d="district.arteries" class="road" stroke-width="19" />
        </g>
        <path class="buildings" :d="district.buildings" />
      </svg>
      <svg aria-hidden="true">
        <text
          v-for="label of labels"
          :key="label.index"
          :transform="label.transform"
          text-anchor="middle"
          dominant-baseline="central"
        >
          {{ label.name }}
        </text>
      </svg>
      <span
        v-for="stop in stops"
        :key="stop.id"
        class="stop"
        :style="pointStyle(stop)"
        aria-hidden="true"
        ><BusFront :size="13"
      /></span>
    </div>
    <div class="controls">
      <button
        type="button"
        aria-label="Приблизить"
        :disabled="level === scales.length - 1"
        @click="zoom(1)"
      >
        <Plus :size="20" />
      </button>
      <button type="button" aria-label="Отдалить" :disabled="level === 0" @click="zoom(-1)">
        <Minus :size="20" />
      </button>
      <button type="button" aria-label="К салону" title="К салону" @click="reset">
        <LocateFixed :size="20" />
      </button>
    </div>
    <component
      :is="preview ? 'div' : 'button'"
      class="marker"
      :style="pointStyle(pin)"
      :class="{ static: preview }"
      :aria-label="preview ? undefined : 'Проложить маршрут в ' + brand"
      @click="!preview && emit('route')"
    >
      <span class="pin">
        <img v-if="image && !broken" :src="image" alt="" draggable="false" @error="broken = true" />
        <Scissors v-else-if="config.marker === 'scissors'" :size="27" aria-hidden="true" />
        <MapPin v-else :size="28" aria-hidden="true" />
      </span>
    </component>
    <component
      :is="preview ? 'div' : 'button'"
      class="caption"
      :class="{ static: preview }"
      @click="!preview && emit('route')"
    >
      <span class="words"
        ><strong>{{ brand }}</strong
        ><span v-if="config.note">{{ config.note }}</span></span
      >
      <Navigation v-if="!preview" :size="19" aria-hidden="true" />
    </component>
    <span class="scale" :style="{ width: Math.round(canvas.ratio * measure) + 'px' }"
      >{{ measure }} м</span
    >
    <a
      class="credit"
      target="_blank"
      rel="noopener noreferrer"
      href="https://www.openstreetmap.org/copyright"
      >© OpenStreetMap contributors</a
    >
  </section>
</template>

<style scoped>
.salon-map {
  --paper: color-mix(in srgb, var(--color-bg), var(--color-text-primary) 6%);
  --road: color-mix(in srgb, var(--color-bg), var(--color-text-primary) 24%);
  --house: color-mix(in srgb, var(--color-bg), var(--color-text-primary) 14%);
  --ink: var(--color-text-primary);
  --floating: var(--color-surface-1);
  position: relative;
  isolation: isolate;
  overflow: hidden;
  height: 100%;
  min-height: clamp(23rem, 42vw, 32rem);
  background: var(--paper);
  color: var(--ink);
  font-family: var(--font-body, inherit);
  text-align: left;
  container-type: inline-size;
}

.paper,
.paper > svg {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.paper {
  cursor: grab;
  touch-action: pan-y pinch-zoom;
  user-select: none;
}
.paper:active {
  cursor: grabbing;
}
.paper.picking {
  cursor: crosshair;
}
.paper:focus-visible {
  outline: 2px solid var(--color-link);
  outline-offset: -3px;
}
.paper > svg {
  pointer-events: none;
}
.buildings {
  fill: var(--house);
  stroke: var(--paper);
  stroke-width: 0.8;
}
.road {
  stroke: var(--road);
}
.edge {
  stroke: var(--color-border);
}
.lanes {
  stroke: color-mix(in srgb, var(--road) 65%, var(--paper));
}
.paths {
  stroke: color-mix(in srgb, var(--road) 46%, var(--paper));
}
.parks {
  fill: color-mix(in srgb, #729882 42%, var(--paper));
}
.water {
  fill: color-mix(in srgb, #5dacc7 48%, var(--paper));
}
text {
  font-family: inherit;
  font-size: 13px;
  font-weight: 650;
  fill: var(--ink);
  stroke: var(--road);
  stroke-linejoin: round;
  stroke-width: 4px;
  paint-order: stroke;
}
.stop {
  display: grid;
  place-items: center;
  position: absolute;
  pointer-events: none;
  transform: translate(-50%, -50%);
  width: 19px;
  height: 19px;
  border-radius: 5px;
  background: var(--paper);
  color: var(--color-text-secondary);
  box-shadow: 0 0 0 1px var(--color-border);
}
.controls,
.caption {
  position: absolute;
  background: var(--floating);
  box-shadow:
    0 4px 16px #0002,
    0 1px 3px #0002;
  border: 1px solid var(--color-border);
  border-radius: 0.85rem;
}
.controls {
  right: 14px;
  top: 14px;
  display: grid;
  z-index: 2;
}
.controls button {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  color: inherit;
}
.controls button + button {
  border-top: 1px solid var(--color-border);
}
.controls button:disabled {
  opacity: 0.38;
  cursor: default;
}
.controls button:enabled:hover,
button.caption:hover {
  color: var(--color-link);
}
.static {
  pointer-events: none;
}
.marker {
  position: absolute;
  transform: translate(-50%, -100%);
  padding-bottom: 9px;
  display: flex;
  justify-content: center;
  align-items: center;
}
.marker:before,
.marker:after {
  content: '';
  position: absolute;
  bottom: 0;
  left: 50%;
  width: 64px;
  height: 32px;
  border-radius: 100%;
  background: color-mix(in srgb, var(--color-accent) 30%, transparent);
  transform: translate(-50%, 50%);
}
.marker:after {
  width: 110px;
  height: 56px;
  background: color-mix(in srgb, var(--color-accent) 12%, transparent);
  border: 1px solid color-mix(in srgb, var(--color-accent) 35%, transparent);
}
.pin {
  width: 60px;
  height: 60px;
  display: grid;
  place-items: center;
  position: relative;
  z-index: 1;
  transform: rotate(-45deg);
  background: var(--color-accent);
  color: var(--on-accent);
  border-radius: 50% 50% 50% 10%;
  box-shadow:
    0 0 0 2px var(--floating),
    -5px 5px 12px #0004;
}
.pin > * {
  transform: rotate(45deg);
}
.pin img {
  width: 48px;
  height: 48px;
  border-radius: 50%;
  object-fit: contain;
  background: var(--floating);
}
.caption {
  bottom: 2rem;
  left: 14px;
  padding: 0.72rem 1rem;
  max-width: calc(100% - 28px);
  display: flex;
  align-items: center;
  gap: 1rem;
  text-align: left;
  color: inherit;
}
.words {
  display: grid;
  max-width: 15rem;
  min-width: 0;
  overflow-wrap: anywhere;
  gap: 0.15rem;
}
.words strong,
.words > span {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}
.words strong {
  font-weight: 750;
  font-size: 1rem;
}
.words > span {
  font-size: 0.875rem;
  color: var(--color-text-secondary);
}
.caption svg {
  flex: none;
  color: var(--color-link);
}
.scale {
  position: absolute;
  bottom: 5px;
  left: 14px;
  text-align: center;
  font-size: 11px;
  border: solid var(--ink);
  border-width: 0 1px 2px;
  line-height: 13px;
  background: var(--paper);
  pointer-events: none;
  white-space: nowrap;
}
.credit {
  position: absolute;
  bottom: 0;
  right: 0;
  color: var(--ink);
  background: var(--paper);
  font-size: 12px;
  line-height: 1.4;
  padding: 0.16rem 0.4rem;
}
@container (max-width:300px) {
  .scale {
    display: none;
  }
  .caption {
    padding: 0.6rem 0.8rem;
  }
}
@media (prefers-reduced-motion: no-preference) {
  .pin {
    transition: translate 0.22s;
  }
  button.marker:hover .pin {
    translate: 0 -4px;
  }
}
</style>
