<script setup lang="ts">
/**
 * Flash — one-shot status message (success / error / info).
 *
 * Use for "Saved ✓", "Upload failed", etc. Wraps the global .flash
 * primitive. The slot is the message body.
 */
interface Props {
  type?: 'ok' | 'error' | 'info'
}
withDefaults(defineProps<Props>(), { type: 'info' })
</script>

<template>
  <div :class="['flash', `flash--${type}`]" role="status">
    <slot />
  </div>
</template>