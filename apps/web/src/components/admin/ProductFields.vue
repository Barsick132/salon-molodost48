<script setup lang="ts">
import { computed } from 'vue';
import { MAX_HOME_PRODUCTS, type ProductBlock, type Products } from '@molodost/shared';
import { formatProductPrice } from '@/utils/products';
import ListingFields from './ListingFields.vue';

const props = defineProps<{ products: Products; loading: boolean; failed: boolean }>();
defineEmits<{ refresh: [] }>();
const model = defineModel<ProductBlock>({ required: true });
const rows = computed(() =>
  props.products.items.map((item) => ({
    ...item,
    available: !item.archived,
    meta: [
      item.demo && 'Демо',
      item.brand,
      item.category,
      item.badge,
      item.volume,
      formatProductPrice(item.price),
    ]
      .filter(Boolean)
      .join(' · '),
    note: item.archived ? 'В архиве · место сохранено' : '',
  })),
);
</script>

<template>
  <ListingFields
    v-model="model"
    section="products"
    :options="products.options"
    :rows="rows"
    :limit="MAX_HOME_PRODUCTS"
    :loading="loading"
    :failed="failed"
    @refresh="$emit('refresh')"
  />
</template>
