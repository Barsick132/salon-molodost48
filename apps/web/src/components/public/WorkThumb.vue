<script setup lang="ts">
import type { Work } from '@molodost/shared';
import { isVideo, workUrl } from '@/utils/gallery';
import { ref, watch } from 'vue';
const props = defineProps<{ item: Work; admin?: boolean; alt?: string }>();
const failed = ref(false);
watch(
  () => props.item.id,
  () => {
    failed.value = false;
  },
);
</script>
<template>
  <span class="work-thumb">
    <span v-if="failed" class="fallback">{{ isVideo(item) ? 'Видео' : 'Нет превью' }}</span>
    <video
      v-else-if="isVideo(item) && !item.thumbnail"
      :src="workUrl(item, admin) + '#t=0.1'"
      preload="metadata"
      muted
      playsinline
      aria-hidden="true"
      @error="failed = true"
    ></video>
    <img
      v-else
      :src="workUrl(item, admin, true)"
      :alt="alt || ''"
      loading="lazy"
      decoding="async"
      @error="failed = true"
    />
    <span class="play" v-if="isVideo(item)" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <path d="M7 4.5v15l13-7.5Z" />
      </svg>
    </span>
  </span>
</template>
<style scoped>
.work-thumb {
  position: relative;
  display: block;
  overflow: hidden;
  width: 100%;
  height: 100%;
  background: var(--color-surface-2);
  isolation: isolate;
}
.work-thumb :is(img, video) {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.65s var(--ease-out);
}
.fallback,
.play {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  margin: auto;
  font-size: 0.875rem;
}
.play {
  width: clamp(2rem, 4vw, 3.75rem);
  height: auto;
  aspect-ratio: 1;
  border-radius: 100%;
  background: #14141499;
  backdrop-filter: blur(10px);
  color: white;
  border: 1px solid #fffa;
}
</style>
