<script setup lang="ts">
import type { Promotion } from '@molodost/shared';
import PromotionMeta from './PromotionMeta.vue';
import { useMeasure } from '@/composables/useMeasurement';

const measure = useMeasure();
defineProps<{ items: Promotion[]; home?: boolean; preview?: boolean }>();
</script>

<template>
  <ul class="offers">
    <li v-for="(item, index) in items" :key="item.id">
      <RouterLink
        :to="'/promotions/' + item.id"
        @click.capture="measure('promotion', 'promotions', item.id)"
        class="offer"
        :class="{ illustrated: item.imageUrl }"
        :aria-label="item.title"
      >
        <div v-if="item.imageUrl" class="art">
          <img
            :src="preview ? item.imageUrl.replace('/api/', '/api/admin/') : item.imageUrl"
            :alt="item.alt"
            :style="{ objectPosition: item.photoFocus }"
            :loading="!home && index === 0 ? 'eager' : 'lazy'"
          />
        </div>
        <div class="copy">
          <PromotionMeta :item="item" />
          <component :is="home ? 'h3' : 'h2'" class="name">{{ item.title }}</component>
          <p>{{ item.description }}</p>
          <span class="more">Подробнее</span>
        </div>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
.offers {
  container-type: inline-size;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: clamp(1.1rem, 2.2vw, 2.5rem);
  overflow-wrap: anywhere;
}
.offer {
  display: flex;
  flex-direction: column;
  height: 100%;
  background: var(--color-surface-1);
  color: var(--color-text-primary);
}
.art {
  position: relative;
  overflow: hidden;
  aspect-ratio: 1.7;
}
.art img {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.8s var(--ease-out);
}
.copy {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: flex-start;
  gap: clamp(1rem, 1.5cqi, 1.5rem);
  padding: clamp(1.35rem, 3cqi, 3.6rem);
  min-width: 0;
}
.name {
  font: 500 clamp(2rem, 3.55cqi, 3.8rem)/1.13 var(--display);
  text-transform: uppercase;
  letter-spacing: -0.035em;
  text-wrap: balance;
}
.offer:not(.illustrated) .copy {
  border-top: 0.3rem solid var(--accent);
  justify-content: center;
}
.offer:not(.illustrated) .name {
  font-size: clamp(2.3rem, 5cqi, 5.3rem);
}
.copy p {
  color: var(--color-text-secondary);
  line-height: 1.6;
  font-size: clamp(1rem, 1.32cqi, 1.25rem);
  max-width: 52ch;
  overflow: hidden;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
}
.more {
  font-weight: 670;
  margin-block: 0.65rem 0.35rem;
  text-decoration: underline;
  text-decoration-color: var(--color-border-strong);
  text-underline-offset: 0.35em;
}
.illustrated .more {
  margin-top: auto;
  padding-top: 0.65rem;
}
.offer:is(:hover, :focus-visible) img {
  transform: scale(1.055);
}
.offer:is(:hover, :focus-visible) .more {
  color: var(--color-link);
  text-decoration-color: currentColor;
}
/* A single feature leads an odd collection, so there is never an orphan at the end. */
li:first-child:nth-last-child(odd) {
  grid-column: 1 / -1;
}
@container (min-width: 46rem) {
  li:first-child:nth-last-child(odd) .illustrated {
    display: grid;
    grid-template-columns: 48% minmax(0, 1fr);
  }
  li:first-child:nth-last-child(odd) .art {
    aspect-ratio: auto;
    min-height: clamp(22rem, 34cqi, 36rem);
  }
  li:first-child:nth-last-child(odd) .copy {
    justify-content: center;
    padding: clamp(2rem, 4cqi, 4.75rem);
  }
  li:first-child:nth-last-child(odd) .name {
    font-size: clamp(2.6rem, 4.8cqi, 5.25rem);
  }
  li:first-child:nth-last-child(odd) .more {
    margin-top: 0;
  }
}
@media (max-width: 810px) {
  .offers {
    grid-template-columns: minmax(0, 1fr);
  }
  .art {
    aspect-ratio: 1.42;
  }
}
</style>
