<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Search } from '@lucide/vue';
import { api } from '@/api/client';
import { usePageMeasurement } from '@/composables/useMeasurement';
import { usePublicListing } from '@/composables/usePublicListing';
import { useSiteStore } from '@/stores/site';
import type { ServiceCategorySummary } from '@/types/services';
import ListingLinks from '@/components/public/ListingLinks.vue';
import ProductDetailsView from '@/components/public/ProductDetailsView.vue';
import ProductsDisplay from '@/components/public/ProductsDisplay.vue';
import NotFoundPage from '@/pages/NotFoundPage.vue';

const route = useRoute();
const site = useSiteStore();
const { data, state, load } = usePublicListing('products');
const product = computed(() => data.value?.items.find((item) => item.id === route.params.id));
usePageMeasurement(() => {
  if (state.value !== 'ready') return null;
  if (!route.params.id) return { page: 'products' };
  return product.value ? { page: 'product', target: product.value.id } : null;
});

const query = ref('');
const searchable = computed(() => (data.value?.items.length ?? 0) > 4);
const visible = computed(() => {
  const items = data.value?.items ?? [];
  const needle = query.value.trim().toLowerCase();
  if (!searchable.value || !needle) return items;
  return items.filter((item) =>
    [item.title, item.brand, item.category].some((value) => value.toLowerCase().includes(needle)),
  );
});

// Only a real, visible category should lead back to the price list. The product
// itself remains available if services are switched off, slow or unavailable.
const category = shallowRef<ServiceCategorySummary>();
watch([product, () => site.settings.pages.servicesEnabled], async ([item, enabled], _, cleanup) => {
  category.value = undefined;
  if (!enabled || !item?.serviceCategoryId) return;
  const controller = new AbortController();
  cleanup(() => controller.abort());
  const { signal } = controller;
  const catalogue = await api<{ categories: ServiceCategorySummary[] }>('/services', {
    signal,
    cache: 'no-store',
  }).catch(() => null);
  if (!signal.aborted) {
    category.value = catalogue?.categories.find(
      (entry) => entry.id === item.serviceCategoryId && entry.services.length,
    );
  }
});
</script>

<template>
  <NotFoundPage v-if="state === 'missing' || (state === 'ready' && route.params.id && !product)" />
  <div v-else class="products-page container">
    <div v-if="state === 'failed'" role="alert">
      Не удалось загрузить товары.
      <button type="button" class="site-action" @click="load">Повторить</button>
    </div>
    <p v-else-if="!data" role="status">Загружаем товары…</p>
    <template v-else-if="product">
      <ListingLinks to="/products" label="Все товары" link-label="Ссылка на товар" />
      <ProductDetailsView :item="product" :category="category" />
    </template>
    <template v-else>
      <header>
        <h1>{{ data.options.title }}</h1>
        <p v-if="data.options.description">{{ data.options.description }}</p>
      </header>
      <label v-if="searchable" class="search">
        <Search :size="19" aria-hidden="true" />
        <input
          v-model="query"
          type="search"
          placeholder="Название, бренд или категория"
          aria-label="Поиск товаров"
        />
      </label>
      <ProductsDisplay v-if="visible.length" :items="visible" />
      <div v-else role="status">
        Товары не найдены. <button type="button" @click="query = ''">Сбросить поиск</button>
      </div>
    </template>
  </div>
</template>

<style scoped>
.products-page {
  padding-block: clamp(2rem, 4.6vw, 5rem) clamp(4rem, 7vw, 8rem);
  overflow-wrap: anywhere;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.4rem 3rem;
  margin-bottom: clamp(2rem, 3.8vw, 4rem);
}
h1 {
  font: 500 clamp(2.85rem, 7.8vw, 8rem)/1.12 var(--display);
  letter-spacing: -0.045em;
  text-transform: uppercase;
}
header p {
  max-width: 39ch;
  white-space: pre-line;
  font-size: clamp(1.05rem, 1.5vw, 1.4rem);
  line-height: 1.52;
  text-wrap: pretty;
}
.search {
  display: flex;
  align-items: center;
  gap: 0.8rem;
  max-width: 26rem;
  margin-bottom: 2rem;
  border-bottom: 1px solid var(--color-border-strong);
}
.search input {
  width: 100%;
  min-width: 0;
  min-height: 3rem;
  border: none;
  background: transparent;
  color: inherit;
}
.search input::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}
[role='status'] button {
  min-height: 44px;
  font-weight: 670;
  text-decoration: underline;
  text-underline-offset: 0.25em;
}
</style>
