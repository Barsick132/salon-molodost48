<script setup lang="ts">
import { ArrowDown, ArrowUp, GripVertical } from '@lucide/vue';

defineProps<{
  disabled: boolean;
  first: boolean;
  last: boolean;
  handleTitle: string;
  name?: string;
}>();

defineEmits<{
  move: [direction: -1 | 1];
  dragstart: [event: DragEvent];
  dragend: [];
}>();
</script>

<template>
  <div class="order-controls">
    <span
      class="grip"
      :draggable="!disabled && !(first && last)"
      :title="handleTitle"
      aria-hidden="true"
      @dragstart="$emit('dragstart', $event)"
      @dragend="$emit('dragend')"
    >
      <GripVertical :size="20" aria-hidden="true" />
    </span>
    <button
      type="button"
      :disabled="disabled || first"
      @click="$emit('move', -1)"
      title="Выше"
      :aria-label="name ? 'Переместить выше «' + name + '»' : 'Переместить выше'"
    >
      <ArrowUp :size="18" aria-hidden="true" />
    </button>
    <button
      type="button"
      :disabled="disabled || last"
      @click="$emit('move', 1)"
      title="Ниже"
      :aria-label="name ? 'Переместить ниже «' + name + '»' : 'Переместить ниже'"
    >
      <ArrowDown :size="18" aria-hidden="true" />
    </button>
  </div>
</template>

<style scoped>
.order-controls {
  display: grid;
  align-content: center;
  justify-items: center;
  color: var(--color-text-secondary);
}
button {
  display: grid;
  place-items: center;
  width: 2.3rem;
  height: 2.2rem;
  border-radius: 0.45rem;
}
button:disabled,
.grip[draggable='false'] {
  opacity: 0.4;
  cursor: not-allowed;
}
button:hover:enabled,
.grip[draggable='true']:hover {
  background: var(--color-surface-3);
}
.grip {
  cursor: grab;
  user-select: none;
  padding: 0.15rem 0.5rem;
  display: grid;
  place-items: center;
  border-radius: 0.4rem;
}
.grip:active {
  cursor: grabbing;
}
@media (max-width: 600px) {
  button {
    height: 44px;
    width: 38px;
  }
  .grip {
    display: none;
  }
}
</style>
