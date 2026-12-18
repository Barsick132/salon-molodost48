<script setup lang="ts">
/** Icon-only action. Supply an accessible label and a decorative icon in the slot. */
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