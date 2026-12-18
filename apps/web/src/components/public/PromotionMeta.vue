<script setup lang="ts">
import { CalendarDays } from '@lucide/vue';
import type { PromotionDetails } from '@molodost/shared';
import { promotionPeriod } from '@/utils/promotions';

defineProps<{ item: PromotionDetails }>();
</script>

<template>
  <div v-if="item.badge || item.startDate || item.endDate" class="promotion-meta">
    <span v-if="item.badge" class="stamp">{{ item.badge }}</span>
    <span v-if="item.startDate || item.endDate" class="period">
      <CalendarDays :size="18" aria-hidden="true" />
      {{ promotionPeriod(item) }}
    </span>
  </div>
</template>

<style scoped>
.promotion-meta,
.period {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}
.promotion-meta {
  flex-wrap: wrap;
  gap: 1rem 1.3rem;
  font-weight: 650;
  font-size: 0.94rem;
}
.period {
  color: var(--color-text-secondary);
}
.stamp {
  max-width: 95%;
  background: var(--accent);
  color: var(--on-accent);
  padding: 0.38em 0.75em;
  font: 520 clamp(1.2rem, 2.2cqi, 1.75rem)/1.15 var(--display);
  letter-spacing: -0.02em;
  text-transform: uppercase;
  transform: rotate(-3deg);
}
</style>
