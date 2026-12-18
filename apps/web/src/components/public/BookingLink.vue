<script setup lang="ts">
import { CalendarCheck } from '@lucide/vue';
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
    <CalendarCheck :size="18" aria-hidden="true" />
    <span>{{ cta.label }}</span>
  </a>
</template>
