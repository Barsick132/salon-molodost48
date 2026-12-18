<script setup lang="ts">
import { availableLink } from '@/utils/publicRoutes';
import { CalendarCheck } from '@lucide/vue';
import { useSiteStore } from '@/stores/site';
import { computed } from 'vue';
import type { MetricArea } from '@/types/analytics';
import { useCtaMeasurement } from '@/composables/useMeasurement';

defineProps<{ area: MetricArea }>();
const measureCta = useCtaMeasurement();
const site = useSiteStore();
const cta = computed(() => site.settings.cta);
const visible = computed(() => {
  const url = cta.value.url?.trim();
  return cta.value.label?.trim() && availableLink(url, site.settings, window.location.origin);
});
</script>

<template>
  <a
    v-if="visible"
    :href="cta.url"
    class="site-action"
    @click.capture="measureCta(area, cta.url)"
    :target="cta.url.startsWith('https://') ? '_blank' : undefined"
    rel="noopener noreferrer"
  >
    <CalendarCheck :size="18" aria-hidden="true" />
    <span>{{ cta.label }}</span>
  </a>
</template>
