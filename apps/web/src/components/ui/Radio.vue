<script setup lang="ts">
/**
 * Radio — single radio button with custom styling.
 *
 * The native <input type="radio"> is the source of truth (a11y, focus,
 * form behaviour, keyboard nav) but it's visually hidden — the visible
 * control is the styled `.radio` span. The wrapper <label> makes the
 * whole row clickable and associates the visible text with the input.
 *
 * Use one of:
 *   - <Radio v-model="selected" value="a" label="Apple" />
 *   - <Radio v-model="selected" value="b">Banana</Radio>  (default slot)
 *
 * The component is controlled: parent owns the value. We emit `update:modelValue`
 * with the literal value (not a DOM event) so v-model stays simple.
 */
import { computed } from 'vue';

interface Props {
  modelValue: string | number | boolean | undefined | null;
  value: string | number | boolean;
  label?: string;
  /** Pass-through to <input>: disabled, name, id. */
  disabled?: boolean;
  name?: string;
  id?: string;
}

const props = withDefaults(defineProps<Props>(), {
  label: '',
  disabled: false,
  name: '',
  id: '',
});

defineEmits<{
  (e: 'update:modelValue', v: string | number | boolean): void;
}>();

const isChecked = computed(() => props.modelValue === props.value);
</script>

<template>
  <label :class="['radio', { 'radio--checked': isChecked, 'radio--disabled': disabled }]">
    <input
      type="radio"
      class="radio__input"
      :name="name"
      :id="id"
      :value="value"
      :checked="isChecked"
      :disabled="disabled"
      @change="$emit('update:modelValue', value)"
    />
    <span class="radio__control" aria-hidden="true">
      <span class="radio__dot" />
    </span>
    <span class="radio__label">
      <slot>{{ label }}</slot>
    </span>
  </label>
</template>

<style scoped>
.radio {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  cursor: pointer;
  user-select: none;
  font-size: var(--font-size-sm, 0.875rem);
  color: var(--color-text-secondary);
  padding: 0.35rem 0;
}
.radio:hover {
  color: var(--color-text-primary);
}
.radio--disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}
.radio__input {
  /* Visually hidden but still focusable + accessible to screen readers. */
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0, 0, 0, 0);
  white-space: nowrap;
  border: 0;
}
.radio__control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  border: 1.5px solid var(--color-border-strong);
  background: var(--color-surface-2);
  flex-shrink: 0;
  transition:
    border-color var(--duration-fast, 120ms) var(--ease-out, ease),
    background var(--duration-fast, 120ms) var(--ease-out, ease),
    box-shadow var(--duration-fast, 120ms) var(--ease-out, ease);
}
.radio__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--color-accent);
  transform: scale(0);
  transition: transform var(--duration-fast, 150ms) var(--ease-out, ease);
}
.radio--checked .radio__control {
  border-color: var(--color-accent);
  background: var(--color-surface-1);
}
.radio--checked .radio__dot {
  transform: scale(1);
}
.radio__input:focus-visible + .radio__control {
  /* Keyboard focus: ring around the visible control. */
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 40%, transparent);
  outline: none;
}
.radio__label {
  line-height: 1.3;
}
</style>
