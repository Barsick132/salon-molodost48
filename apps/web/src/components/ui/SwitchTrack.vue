<script setup lang="ts">
defineProps<{ checked: boolean }>();
</script>

<template>
  <span class="switch-track" :class="{ 'switch-track--on': checked }" aria-hidden="true"></span>
</template>

<style scoped>
.switch-track {
  display: inline-flex;
  flex: none;
  width: 44px;
  height: 26px;
  padding: 3px;
  border-radius: 99px;
  background: var(--color-text-muted);
  transition: background-color 0.18s;
}
.switch-track::after {
  content: '';
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-surface-1);
  transition: transform 0.18s;
}
.switch-track--on {
  background: var(--accent);
}
.switch-track--on::after {
  background: var(--on-accent);
  transform: translateX(18px);
}
</style>
