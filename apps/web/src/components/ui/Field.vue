<script setup lang="ts">
/**
 * Field — label + control + hint/error wrapper.
 *
 * Wraps any form control in a `.field` with optional `.field__label`
 * and `.field__hint` / `.field__error` slots.
 *
 * The default slot is where you put `<input>`, `<textarea>`, `<select>` —
 * they will inherit `.field__input` if you add that class manually.
 * We don't wrap the slot in our own <input> to keep this component
 * layout-agnostic (textarea vs input vs custom select).
 */
interface Props {
  label?: string
  hint?: string
  error?: string
  required?: boolean
  /** Override the wrapping element (default <label>). */
  as?: 'label' | 'div'
}
withDefaults(defineProps<Props>(), {
  required: false,
  as: 'label',
})
</script>

<template>
  <component :is="as" class="field">
    <span v-if="label || required" class="field__label">
      {{ label }}<span v-if="required" class="field__required" aria-hidden="true">*</span>
    </span>
    <slot />
    <span v-if="error" class="field__error" role="alert">{{ error }}</span>
    <span v-else-if="hint" class="field__hint">{{ hint }}</span>
  </component>
</template>

<style scoped>
.field__required { color: var(--color-danger); margin-left: 0.2em; }
.field__error { font-size: 0.75rem; color: var(--color-danger); }
</style>