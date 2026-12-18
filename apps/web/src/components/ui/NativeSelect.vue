<script setup lang="ts" generic="T">
import { ChevronDown } from '@lucide/vue';

defineOptions({ inheritAttrs: false });
const value = defineModel<T>({ required: true });
</script>

<template>
  <span class="native-select">
    <select v-bind="$attrs" v-model="value" class="field__input">
      <slot />
    </select>
    <ChevronDown :size="18" aria-hidden="true" />
  </span>
</template>

<style scoped>
.native-select {
  position: relative;
  display: flex;
  min-width: 0;
  max-width: 100%;
}
.native-select select {
  appearance: none;
  width: 100%;
  min-width: 0;
  padding-inline-end: 2.6rem;
  text-overflow: ellipsis;
}
.native-select svg {
  pointer-events: none;
  position: absolute;
  inset-inline-end: 0.8rem;
  top: 50%;
  transform: translateY(-50%);
  color: var(--color-text-secondary);
}
</style>
