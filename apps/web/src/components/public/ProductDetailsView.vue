<script setup lang="ts">
import { computed } from 'vue';
import { ArrowUpRight, Phone } from '@lucide/vue';
import type { ProductDetails } from '@molodost/shared';
import { useMeasure } from '@/composables/useMeasurement';
import { useSiteStore } from '@/stores/site';
import type { ServiceCategorySummary } from '@/types/services';
import { phoneToTel, pickBookingPhone } from '@/utils/phone';
import { formatProductPrice } from '@/utils/products';
import ProductArt from './ProductArt.vue';

defineProps<{ item: ProductDetails; preview?: boolean; category?: ServiceCategorySummary }>();
const site = useSiteStore();
const measure = useMeasure();
const phone = computed(() => {
  const { servicesPhone, phones } = site.settings.contact;
  return phoneToTel(pickBookingPhone(servicesPhone, phones));
});
</script>

<template>
  <article class="product-detail">
    <div class="spread" :class="{ illustrated: item.imageUrl }">
      <ProductArt :item="item" :preview="preview" />
      <div class="story">
        <div>
          <p v-if="item.brand || item.category" class="byline">
            <strong v-if="item.brand">{{ item.brand }}</strong>
            <span v-if="item.category">{{ item.category }}</span>
          </p>
          <component :is="preview ? 'h3' : 'h1'" class="name">{{ item.title }}</component>
        </div>
        <div v-if="item.price > 0 || item.volume" class="price">
          <strong v-if="item.price > 0">{{ formatProductPrice(item.price) }}</strong>
          <span v-if="item.volume">{{ item.volume }}</span>
        </div>
        <p v-if="item.demo" class="demo">Демонстрационный образец. В продаже его нет.</p>
        <p v-if="item.description" class="description">{{ item.description }}</p>
        <template v-if="!preview && !item.demo">
          <a
            v-if="phone"
            class="site-action"
            :href="phone"
            @click.capture="measure('phone', 'products')"
          >
            <Phone :size="19" aria-hidden="true" />Уточнить наличие
          </a>
          <RouterLink
            v-else
            class="site-action"
            to="/contacts"
            @click.capture="measure('navigate', 'products', 'contacts')"
          >
            Контакты салона
          </RouterLink>
        </template>
        <section v-if="item.usage">
          <component :is="preview ? 'h4' : 'h2'">Как использовать</component>
          <p>{{ item.usage }}</p>
        </section>
        <section v-if="category">
          <component :is="preview ? 'h4' : 'h2'">Услуги в салоне</component>
          <span v-if="preview" class="related">{{ category.name }}</span>
          <RouterLink
            v-else
            :to="{ path: '/services', hash: '#cat-' + category.slug }"
            class="related"
            @click.capture="measure('category', 'products', category.id)"
            >{{ category.name }} <ArrowUpRight :size="20" aria-hidden="true"
          /></RouterLink>
        </section>
      </div>
    </div>
  </article>
</template>

<style scoped>
.product-detail {
  container-type: inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
}
.spread {
  --space: clamp(1.2rem, 2cqi, 2rem);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space);
  align-items: start;
  max-width: 46rem;
  margin-inline: auto;
}
.story {
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space);
}
.byline,
.price {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem 1.3rem;
  color: var(--color-text-secondary);
  font-size: clamp(1rem, 1.45cqi, 1.35rem);
}
.byline {
  margin-bottom: 0.75rem;
}
.byline strong {
  color: var(--color-link);
}
.name {
  font: 500 clamp(2.4rem, 5.6cqi, 5.7rem)/1.1 var(--display);
  letter-spacing: -0.045em;
  text-transform: uppercase;
  text-wrap: balance;
}
.price strong {
  color: var(--color-text-primary);
  font-size: clamp(1.5rem, 2.3cqi, 2.5rem);
  letter-spacing: -0.045em;
  line-height: 1.25;
}
.demo {
  margin-top: calc(0.45rem - var(--space));
  color: var(--color-text-secondary);
  font-size: 0.95rem;
}
.description,
section p {
  line-height: 1.65;
  white-space: pre-line;
}
.description {
  font-size: clamp(1.07rem, 1.47cqi, 1.3rem);
}
section {
  width: 100%;
  border-top: 1px solid var(--color-border);
  padding-top: var(--space);
}
section p,
.related {
  margin-top: 0.75rem;
  font-size: clamp(1rem, 1.2cqi, 1.16rem);
  color: var(--color-text-secondary);
}
.related {
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  min-height: 44px;
  font-weight: 670;
  color: var(--color-link);
  text-decoration: underline;
  text-underline-offset: 0.25em;
}
@container (min-width: 48rem) {
  .illustrated {
    grid-template-columns: 48% minmax(0, 1fr);
    gap: 5cqi;
    max-width: none;
  }
  .illustrated .art {
    position: sticky;
    top: calc(var(--header-height) + 1.5rem);
    max-width: max(25rem, 100svh - var(--header-height) - 3rem);
    width: 100%;
    justify-self: center;
  }
  .illustrated .story {
    padding-top: 1.25rem;
  }
}
</style>
