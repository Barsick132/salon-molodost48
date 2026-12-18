<script setup lang="ts">
import { computed } from 'vue';
import { contentIcon } from '@/utils/advantage-icons';

const props = withDefaults(defineProps<{ name: string; size?: number | string }>(), { size: 22 });
const icon = computed(() => contentIcon(props.name));
</script>

<template>
  <component v-if="icon" :is="icon" :size="size" aria-hidden="true" />
  <span v-else-if="name" aria-hidden="true">{{ name }}</span>
</template>
