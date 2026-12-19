<script setup lang="ts">
import { ArrowUpRight } from '@lucide/vue';
import type { Product } from '@molodost/shared';
import ProductArt from './ProductArt.vue';
import { useMeasure } from '@/composables/useMeasurement';
import { formatProductPrice } from '@/utils/products';

const measure = useMeasure();
defineProps<{ items: Product[]; home?: boolean; preview?: boolean }>();
</script>

<template>
  <ul class="products-display" :class="{ many: items.length > 4 }">
    <li v-for="(item, index) in items" :key="item.id">
      <RouterLink
        class="product"
        :class="{ illustrated: item.imageUrl }"
        :to="'/products/' + item.id"
        :aria-label="item.title"
        :aria-description="
          [item.demo && 'Демо', item.brand, item.volume, formatProductPrice(item.price)]
            .filter(Boolean)
            .join(', ')
        "
        @click.capture="measure('product', 'products', item.id)"
      >
        <ProductArt :item="item" :preview="preview" :lazy="home || index > 1" />
        <div class="caption">
          <div v-if="item.brand || item.category" class="line">
            <b v-if="item.brand">{{ item.brand }}</b>
            <span v-if="item.category">{{ item.category }}</span>
          </div>
          <component :is="home ? 'h3' : 'h2'" class="name">{{ item.title }}</component>
          <p v-if="!item.imageUrl || items.length === 1" class="summary">{{ item.description }}</p>
          <div class="price">
            <strong>{{ formatProductPrice(item.price) }}</strong>
            <span v-if="item.volume">{{ item.volume }}</span>
            <span class="open"><ArrowUpRight :size="24" aria-hidden="true" /></span>
          </div>
        </div>
      </RouterLink>
    </li>
  </ul>
</template>

<style scoped>
.products-display {
  --gap: clamp(1rem, 2vw, 2.2rem);
  container-type: inline-size;
  display: flex;
  flex-wrap: wrap;
  gap: clamp(2.25rem, 4vw, 4rem) var(--gap);
  list-style: none;
  overflow-wrap: anywhere;
}
li {
  min-width: 0;
  flex: 0 0 100%;
}
.product,
.caption {
  display: flex;
  flex-direction: column;
}
.product {
  height: 100%;
  gap: clamp(1rem, 1.7cqi, 1.7rem);
  color: var(--color-text-primary);
}
.caption {
  flex: 1;
  gap: 0.65rem;
  min-width: 0;
}
.line,
.price {
  display: flex;
  align-items: center;
  gap: 0.5rem 1rem;
  color: var(--color-text-secondary);
}
.line {
  justify-content: space-between;
  font-size: clamp(0.93rem, 1.2cqi, 1.12rem);
}
.line b {
  color: var(--color-link);
}
.line span:not(:only-child) {
  text-align: right;
}
.name {
  font: 500 clamp(1.9rem, 3.45cqi, 3.65rem)/1.14 var(--display);
  letter-spacing: -0.035em;
  text-transform: uppercase;
  text-wrap: balance;
}
.price {
  margin-top: auto;
  padding-top: 0.45rem;
  font-size: clamp(0.95rem, 1.3cqi, 1.15rem);
}
.price strong {
  white-space: nowrap;
  letter-spacing: -0.03em;
  color: var(--color-text-primary);
  font-size: clamp(1.27rem, 1.85cqi, 1.9rem);
}
.open {
  display: grid;
  place-items: center;
  margin-left: auto;
  flex: none;
  width: clamp(44px, 4cqi, 60px);
  aspect-ratio: 1;
  border-radius: 50%;
  border: 1px solid var(--color-border-strong);
  color: var(--color-text-primary);
  transition:
    background-color 0.2s,
    border-color 0.2s;
}
.product:is(:hover, :focus-visible) .open {
  color: var(--on-accent);
  background: var(--accent);
  border-color: var(--accent);
}
@media (hover: hover) and (prefers-reduced-motion: no-preference) {
  .product:is(:hover, :focus-visible) {
    --art-scale: 1.055;
  }
}
.product:not(.illustrated) {
  background: var(--color-surface-1);
  border-top: 0.24rem solid var(--accent);
  padding: clamp(1.3rem, 3cqi, 3rem);
}
.summary {
  display: -webkit-box;
  overflow: hidden;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 4;
  color: var(--color-text-secondary);
  line-height: 1.6;
  margin-block: 0.5rem 1.25rem;
}
.illustrated .summary {
  display: none;
}
@container (min-width: 39rem) {
  li:not(:only-child) {
    flex-basis: calc((100% - var(--gap)) / 2);
  }
  li:only-child .illustrated {
    flex-direction: row;
    align-items: center;
    gap: clamp(1.5rem, 4cqi, 4rem);
  }
  li:only-child .art {
    width: 43%;
  }
  li:only-child .name {
    font-size: clamp(2.25rem, 5.4cqi, 5.75rem);
  }
  li:only-child .summary {
    display: -webkit-box;
    font-size: clamp(1rem, 1.55cqi, 1.35rem);
  }
}
@container (min-width: 63rem) {
  .many li {
    flex-basis: calc((100% - 2 * var(--gap)) / 3);
  }
  .many .name {
    font-size: clamp(1.9rem, 2.65cqi, 2.6rem);
  }
}
</style>
