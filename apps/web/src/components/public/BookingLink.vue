<script setup lang="ts">
import { useSiteStore } from '@/stores/site';
import { computed } from 'vue';
const site = useSiteStore();
const cta = computed(() => site.settings.cta);
const visible = computed(() => {
  const url = cta.value.url?.trim();
  return (
    cta.value.label?.trim() &&
    url &&
    url !== '#' &&
    (!!site.settings.gallery || !/^\/gallery(?:[/?#]|$)/.test(url)) &&
    (site.settings.pages.servicesEnabled || !/^\/services(?:[/?#]|$)/.test(url))
  );
});
</script>

<template>
  <a
    v-if="visible"
    :href="cta.url"
    class="site-action"
    :target="cta.url.startsWith('https://') ? '_blank' : undefined"
    rel="noopener noreferrer"
  >
    <svg
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="1.7"
      stroke-linecap="round"
      aria-hidden="true"
    >
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M7.5 3v4m9-4v4M3 10h18M9 15l2 2 4-4" />
    </svg>
    <span>{{ cta.label }}</span>
  </a>
</template>
