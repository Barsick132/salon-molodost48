<script setup lang="ts">
/**
 * Button — admin/CTA button.
 *
 * Variants: default | primary | ghost
 * Sizes:    sm | md
 * Loading state shows the global .spinner and disables the button.
 *
 * Emits the native click event unchanged.
 */
interface Props {
  variant?: 'default' | 'primary' | 'ghost'
  size?: 'sm' | 'md'
  type?: 'button' | 'submit' | 'reset'
  disabled?: boolean
  loading?: boolean
  block?: boolean
}
withDefaults(defineProps<Props>(), {
  variant: 'default',
  size: 'md',
  type: 'button',
  disabled: false,
  loading: false,
  block: false,
})
defineEmits<{ click: [event: MouseEvent] }>()
</script>

<template>
  <button
    :type="type"
    :disabled="disabled || loading"
    :class="[
      'btn',
      { 'btn--primary': variant === 'primary', 'btn--ghost': variant === 'ghost' },
      { 'btn--block': block, 'btn--sm': size === 'sm' },
    ]"
    @click="$emit('click', $event)"
  >
    <span v-if="loading" class="spinner" aria-hidden="true" />
    <slot />
  </button>
</template>