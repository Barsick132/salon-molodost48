<script setup lang="ts">
/**
 * IconBtn — 28×28 ghost square with a unicode glyph or inline SVG.
 *
 * Used for inline actions (edit ✎, delete ✕, move ↑↓, close ✕).
 * Pass any glyph or SVG in the default slot.
 */
interface Props {
  danger?: boolean
  disabled?: boolean
  title?: string
  ariaLabel?: string
  type?: 'button' | 'submit'
}
withDefaults(defineProps<Props>(), {
  danger: false,
  disabled: false,
  type: 'button',
})
defineEmits<{ click: [event: MouseEvent] }>()
</script>

<template>
  <button
    :type="type"
    :disabled="disabled"
    :class="['icon-btn', { 'icon-btn--danger': danger }]"
    :title="title"
    :aria-label="ariaLabel"
    @click="$emit('click', $event)"
  >
    <slot />
  </button>
</template>