<script setup lang="ts">
import { CalendarDays, BriefcaseBusiness } from '@lucide/vue';
import type { VacancyDetails } from '@molodost/shared';

defineProps<{ item: VacancyDetails }>();
</script>

<template>
  <div v-if="item.salary || item.schedule || item.experience" class="facts">
    <strong v-if="item.salary">{{ item.salary }}</strong>
    <span v-if="item.schedule">
      <CalendarDays :size="18" role="img" aria-label="График" />{{ item.schedule }}
    </span>
    <span v-if="item.experience">
      <BriefcaseBusiness :size="18" role="img" aria-label="Опыт" />{{ item.experience }}
    </span>
  </div>
</template>

<style scoped>
.facts {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.75rem 1.35rem;
  color: var(--color-text-secondary);
  font-size: 0.98rem;
}
.facts strong {
  color: var(--color-link);
  font-size: 1.2em;
  letter-spacing: -0.025em;
}
.facts span {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}
</style>
