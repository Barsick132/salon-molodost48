<script setup lang="ts">
/**
 * Checkbox — single checkbox with custom styling.
 *
 * Same approach as Radio.vue: native <input> is the source of truth
 * (a11y / focus / form), visually hidden, custom-styled .checkbox__control
 * for the visible square + checkmark. Wrap a <label> around the whole
 * row so the label text is also clickable.
 *
 * Use:
 *   <Checkbox v-model="agreed" label="Принимаю условия" />
 *   <Checkbox v-model="agreed">Принимаю условия</Checkbox>
 */
import { computed } from 'vue';

interface Props {
  modelValue: boolean | undefined | null;
  label?: string;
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

const emit = defineEmits<{
  (e: 'update:modelValue', v: boolean): void;
}>();

const isChecked = computed(() => Boolean(props.modelValue));

function onChange(e: Event) {
  emit('update:modelValue', (e.target as HTMLInputElement).checked);
}
</script>

<template>
  <label :class="['check', { 'check--checked': isChecked, 'check--disabled': disabled }]">
    <input
      type="checkbox"
      class="check__input"
      :name="name"
      :id="id"
      :checked="isChecked"
      :disabled="disabled"
      @change="onChange"
    />
    <span class="check__control" aria-hidden="true">
      <!-- Inline SVG so we don't depend on an icon font and the check
           renders crisp at any DPI. -->
      <svg viewBox="0 0 16 16" width="11" height="11" aria-hidden="true">
        <path
          d="M3 8.5L6.5 12L13 4.5"
          stroke="currentColor"
          stroke-width="2.2"
          stroke-linecap="round"
          stroke-linejoin="round"
          fill="none"
        />
      </svg>
    </span>
    <span class="check__label">
      <slot>{{ label }}</slot>
    </span>
  </label>
</template>

<style scoped>
.check {
  display: inline-flex;
  align-items: center;
  gap: 0.6rem;
  cursor: pointer;
  user-select: none;
  font-size: var(--font-size-sm, 0.875rem);
  color: var(--color-text-secondary);
  padding: 0.35rem 0;
}
.check:hover {
  color: var(--color-text-primary);
}
.check--disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}
.check__input {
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
.check__control {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 18px;
  height: 18px;
  border-radius: 4px;
  border: 1.5px solid var(--color-border-strong);
  background: var(--color-surface-2);
  color: var(--on-accent);
  flex-shrink: 0;
  transition:
    border-color var(--duration-fast, 120ms) var(--ease-out, ease),
    background var(--duration-fast, 120ms) var(--ease-out, ease),
    box-shadow var(--duration-fast, 120ms) var(--ease-out, ease);
}
.check--checked .check__control {
  border-color: var(--color-accent);
  background: var(--color-accent);
}
.check__input:focus-visible + .check__control {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--color-accent) 40%, transparent);
  outline: none;
}
.check__label {
  line-height: 1.3;
}
</style>
