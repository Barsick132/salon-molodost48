<script setup lang="ts">
import type { ProductDetails } from '@molodost/shared';

defineProps<{ item: ProductDetails; preview?: boolean; lazy?: boolean }>();
</script>

<template>
  <div
    v-if="item.imageUrl || item.demo || item.badge"
    class="art"
    :class="{ photo: item.imageUrl }"
  >
    <img
      v-if="item.imageUrl"
      :src="preview ? item.imageUrl.replace(/^\/api\//, '/api/admin/') : item.imageUrl"
      :alt="item.alt"
      :style="{ objectPosition: item.photoFocus }"
      :loading="lazy ? 'lazy' : 'eager'"
    />
    <div v-if="item.demo || item.badge" class="labels">
      <span v-if="item.demo">Демо</span>
      <span v-if="item.badge" class="badge">{{ item.badge }}</span>
    </div>
  </div>
</template>

<style scoped>
.art {
  position: relative;
  overflow: hidden;
}
.photo {
  background: var(--color-surface-1);
  aspect-ratio: 1;
}
img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 850ms var(--ease-out);
  transform: scale(var(--art-scale, 1));
}
.labels {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  font-size: clamp(0.84rem, 1.12cqi, 1rem);
  font-weight: 670;
  line-height: 1.3;
}
.photo .labels {
  position: absolute;
  inset: auto 8% clamp(0.85rem, 4%, 1.75rem) 4%;
}
.labels span {
  padding: 0.4em 0.8em;
  background: var(--color-bg);
  color: var(--color-text-primary);
}
.labels .badge {
  color: var(--on-accent);
  background: var(--accent);
}
</style>
