<script setup lang="ts">
import { computed } from 'vue';
import {
  MAX_HOME_PROMOTIONS,
  promotionStatus,
  promotionToday,
  type PromotionBlock,
  type Promotions,
} from '@molodost/shared';
import { promotionPeriod, promotionStatusLabel } from '@/utils/promotions';
import ListingFields from './ListingFields.vue';

const props = defineProps<{ promotions: Promotions; loading: boolean; failed: boolean }>();
defineEmits<{ refresh: [] }>();
const model = defineModel<PromotionBlock>({ required: true });
const rows = computed(() => {
  const today = promotionToday();
  return props.promotions.items.map((item) => {
    const status = promotionStatus(item, today);
    const period = promotionPeriod(item);
    const label = promotionStatusLabel[status];
    return {
      ...item,
      available: status === 'active' || status === 'scheduled',
      meta: [label, period, item.badge].filter(Boolean).join(' · '),
      note:
        status === 'active'
          ? ''
          : label + ' · ' + (status === 'scheduled' ? period : 'место сохранено'),
    };
  });
});
</script>

<template>
  <ListingFields
    v-model="model"
    section="promotions"
    :options="promotions.options"
    :rows="rows"
    :limit="MAX_HOME_PROMOTIONS"
    :loading="loading"
    :failed="failed"
    @refresh="$emit('refresh')"
  />
</template>
