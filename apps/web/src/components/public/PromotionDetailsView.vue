<script setup lang="ts">
import type { PromotionDetails } from '@molodost/shared';
import BookingLink from './BookingLink.vue';
import PromotionMeta from './PromotionMeta.vue';
import { useMeasure } from '@/composables/useMeasurement';

const measure = useMeasure();
defineProps<{ item: PromotionDetails; preview?: boolean }>();
</script>

<template>
  <article class="promotion">
    <div class="spread" :class="{ illustrated: item.imageUrl }">
      <img
        v-if="item.imageUrl"
        :src="preview ? item.imageUrl.replace('/api/', '/api/admin/') : item.imageUrl"
        :alt="item.alt"
        :style="{ objectPosition: item.photoFocus }"
      />
      <div class="story">
        <PromotionMeta :item="item" />
        <component :is="preview ? 'h3' : 'h1'" class="title">{{ item.title }}</component>
        <p v-if="item.description" class="description">{{ item.description }}</p>
        <section v-if="item.conditions">
          <component :is="preview ? 'h4' : 'h2'">Условия акции</component>
          <p>{{ item.conditions }}</p>
        </section>
        <div v-if="!preview" class="actions">
          <BookingLink area="promotions" />
          <RouterLink to="/contacts" @click.capture="measure('navigate', 'promotions', 'contacts')"
            >Контакты салона</RouterLink
          >
        </div>
      </div>
    </div>
  </article>
</template>

<style scoped>
.promotion {
  container-type: inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
}
.spread {
  display: grid;
  gap: clamp(1.6rem, 5cqi, 5rem);
  align-items: start;
}
img {
  object-fit: cover;
  width: 100%;
  aspect-ratio: 1.3;
}
.story {
  display: grid;
  gap: clamp(1.25rem, 2.25cqi, 2.3rem);
  min-width: 0;
  width: 100%;
  max-width: 48rem;
  margin: 0 auto;
}
.title {
  font: 500 clamp(2.25rem, 5.6cqi, 5.7rem)/1.12 var(--display);
  text-transform: uppercase;
  letter-spacing: -0.045em;
  text-wrap: balance;
}
p {
  line-height: 1.65;
  white-space: pre-line;
}
.description {
  font-size: clamp(1.05rem, 1.55cqi, 1.35rem);
}
section {
  padding-block: clamp(1.3rem, 2.25cqi, 2.3rem);
  border-block: 1px solid var(--color-border);
}
section p {
  margin-top: 0.8rem;
  color: var(--color-text-secondary);
}
.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 1rem 1.6rem;
}
.actions a:not(.site-action) {
  font-weight: 650;
  text-decoration: underline;
  text-underline-offset: 0.35em;
  padding-block: 0.7rem;
}
@container (min-width: 48rem) {
  .illustrated {
    grid-template-columns: 43% minmax(0, 1fr);
  }
  img {
    position: sticky;
    top: calc(var(--header-height) + 2rem);
    aspect-ratio: 4 / 5;
    max-height: calc(100svh - var(--header-height) - 4rem);
  }
  .illustrated .story {
    padding-top: 1rem;
  }
}
</style>
