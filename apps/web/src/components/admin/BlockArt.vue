<script setup lang="ts">
import type { BlockType } from '@/stores/blocks';
import type { Work } from '@molodost/shared';
import { BadgePercent, ShoppingBag } from '@lucide/vue';
import WorkThumb from '@/components/public/WorkThumb.vue';
defineProps<{ type: BlockType; photo?: string; work?: Work }>();
</script>
<template>
  <span :class="['art', 'art-' + type]" aria-hidden="true">
    <img v-if="photo" :src="photo" alt="" />
    <WorkThumb v-else-if="work" :item="work" admin />
    <BadgePercent v-else-if="type === 'promotions'" class="promo" :stroke-width="1.5" />
    <ShoppingBag v-else-if="type === 'products'" class="promo" :stroke-width="1.5" />
    <svg v-else viewBox="0 0 80 56" stroke-linecap="round" stroke-linejoin="round" fill="none">
      <g v-if="type === 'hero'">
        <rect x="8" y="7" width="64" height="42" rx="3" fill="currentColor" opacity=".2" />
        <circle cx="56" cy="20" r="7" fill="var(--color-surface-1)" />
        <path
          d="M8 40l20-14 16 10 9-6 19 10v6q0 3-3 3H11q-3 0-3-3Z"
          fill="currentColor"
          opacity=".4"
        />
        <path d="M16 16h21m-21 5h13" stroke="currentColor" stroke-width="3" />
      </g>
      <g v-else-if="type === 'gallery'" fill="currentColor">
        <rect x="7" y="7" width="31" height="42" rx="2" opacity=".4" />
        <rect x="42" y="7" width="31" height="19" rx="2" opacity=".2" />
        <rect x="42" y="30" width="31" height="19" rx="2" />
        <circle cx="23" cy="28" r="10" fill="var(--color-surface-1)" />
        <path d="M21 23.5v9l7-4.5Z" />
      </g>
      <g v-else-if="type === 'faq'" stroke="currentColor" stroke-width="2">
        <path d="M10 12h28m-28 12h35M10 43h32M63 12h7m-7 12h7m-7 19h7M66.5 9v6m0 25v6" />
        <path d="M10 30h52m-52 4h35" opacity=".4" />
      </g>
      <g v-else-if="type === 'cta-strip'" stroke="currentColor">
        <path d="M16 16h48m-40 6h32" stroke-width="3" />
        <rect x="22" y="31" width="36" height="12" rx="6" fill="currentColor" />
      </g>
      <g v-else-if="type === 'stats'" fill="currentColor">
        <rect x="11" y="29" width="15" height="16" rx="2" opacity=".45" />
        <rect x="32" y="21" width="15" height="24" rx="2" opacity=".72" />
        <rect x="53" y="11" width="15" height="34" rx="2" />
      </g>
      <g v-else v-for="x in [7, 31, 55]" :key="x" :transform="'translate(' + x + ',0)'">
        <rect
          v-if="type === 'catalogue'"
          y="10"
          width="18"
          height="24"
          fill="currentColor"
          rx="2"
          opacity=".45"
        />
        <path v-else d="M9 9q1 9 9 10-8 1-9 10Q8 20 0 19q8-1 9-10" fill="currentColor" />
        <path d="M0 39h17M0 44h11" stroke="currentColor" stroke-width="2" />
      </g>
    </svg>
  </span>
</template>
<style scoped>
.art {
  display: grid;
  width: 4.25rem;
  aspect-ratio: 1.33;
  background: var(--color-surface-3);
  overflow: hidden;
  border-radius: 0.5rem;
  color: var(--color-link);
  place-items: center;
  position: relative;
}
.art > img,
.art > .work-thumb {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.art svg {
  width: 100%;
  height: auto;
}
.art .promo {
  width: 56%;
}
</style>
