<script setup lang="ts">
import type { publicProfiles } from '@/utils/socials';
import { useMeasure } from '@/composables/useMeasurement';
const measure = useMeasure();

defineProps<{ profiles: ReturnType<typeof publicProfiles>; compact?: boolean }>();
</script>

<template>
  <ul class="social-links" :class="{ compact }" aria-label="Социальные сети">
    <li v-for="{ key, label, url, icon } in profiles" :key="key">
      <a
        :href="url"
        target="_blank"
        rel="noopener noreferrer"
        :aria-label="label"
        @click.capture="measure('social', compact ? 'footer' : 'contacts', key)"
        :title="compact ? label : undefined"
      >
        <component :is="icon" />
        <span v-if="!compact">{{ label }}</span>
      </a>
    </li>
  </ul>
</template>

<style scoped>
.social-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  list-style: none;
  padding: 0;
  margin: 0.75rem 0 0;
}
.social-links li {
  min-width: 0;
}
.social-links a {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-height: 44px;
  min-width: 44px;
  max-width: 100%;
  gap: 0.6rem;
  padding-inline: 0.9rem 1.1rem;
  border: 1px solid color-mix(in srgb, currentColor 35%, transparent);
  border-radius: 999px;
  color: inherit;
  text-decoration: none;
  font: 600 1rem/1.3 var(--font-base);
  letter-spacing: -0.015em;
  overflow-wrap: anywhere;
}
.social-links svg {
  flex: none;
}
.compact a {
  padding: 0;
}
.social-links a:is(:hover, :focus-visible) {
  background: var(--accent);
  color: var(--on-accent);
  border-color: var(--accent);
}
@media (prefers-reduced-motion: no-preference) {
  .social-links a {
    transition:
      background-color 160ms,
      color 160ms,
      border-color 160ms;
  }
}
</style>
