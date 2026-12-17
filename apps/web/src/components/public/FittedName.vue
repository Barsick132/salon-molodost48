<script setup lang="ts">
import { computed, ref, watch } from 'vue';

const props = defineProps<{
  text: string;
  as?: 'span' | 'h1' | 'h2';
  compact?: boolean;
}>();
const words = computed(() => props.text.trim().split(/[ \t\r\n]+/));
const label = ref<HTMLElement>();

function fit(el: HTMLElement) {
  // Start from the design size again when the name, font or available space changes.
  el.style.removeProperty('font-size');
  if (!el.getBoundingClientRect().width) return;
  const parts = Array.from(el.querySelectorAll('.name-word'));
  const style = getComputedStyle(el);
  const fits = () => {
    const bounds = el.getBoundingClientRect();
    if (parts.some((part) => part.getBoundingClientRect().width > bounds.width)) return false;
    // Keep the sticky header within two lines. The cover can use as many as needed.
    return !props.compact || bounds.height <= 2 * parseFloat(style.lineHeight) + 1;
  };

  if (fits()) return;
  // Find the largest fitting size to subpixel precision, with no minimum.
  let low = 0;
  let high = parseFloat(style.fontSize);
  while (high - low > 0.01) {
    const size = (low + high) / 2;
    el.style.fontSize = `${size}px`;
    if (fits()) low = size;
    else high = size;
  }
  el.style.fontSize = `${low}px`;
}

watch(
  [label, () => props.text],
  ([el], _, cleanup) => {
    // The admin preview renders into its own document.
    const view = el?.ownerDocument.defaultView;
    if (!el || !view) return;
    const fonts = el.ownerDocument.fonts;
    let frame = 0;
    const schedule = () => {
      view.cancelAnimationFrame(frame);
      frame = view.requestAnimationFrame(() => fit(el));
    };
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    if (el.parentElement) observer.observe(el.parentElement);
    view.addEventListener('resize', schedule);
    fonts?.addEventListener('loadingdone', schedule);
    cleanup(() => {
      view.cancelAnimationFrame(frame);
      observer.disconnect();
      view.removeEventListener('resize', schedule);
      fonts?.removeEventListener('loadingdone', schedule);
    });
    fit(el);
  },
  { flush: 'post' },
);
</script>

<template>
  <component :is="as ?? 'span'" ref="label" class="fitted-name">
    <template v-for="(word, i) in words" :key="i"
      >{{ i ? ' ' : '' }}<span class="name-word">{{ word }}</span></template
    >
    <slot />
  </component>
</template>

<style scoped>
.fitted-name {
  min-width: 0;
  overflow-wrap: normal;
  text-wrap: balance;
  -webkit-text-size-adjust: 100%;
  text-size-adjust: 100%;
}
.name-word {
  display: inline-block;
  white-space: nowrap;
  hyphens: none;
}
</style>
