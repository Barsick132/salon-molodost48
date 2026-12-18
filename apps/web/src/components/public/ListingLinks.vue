<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { Check, Link2, List } from '@lucide/vue';
import { useMeasure } from '@/composables/useMeasurement';
import { navigationTarget } from '@/utils/measurement';

const measure = useMeasure();
defineProps<{ to: string; label: string; linkLabel: string }>();
const route = useRoute();
const share = ref<'idle' | 'copied' | 'manual'>('idle');
const link = computed(() => new URL(route.path, window.location.origin).href);
async function copyLink() {
  measure('share', 'content');
  const current = link.value;
  try {
    await navigator.clipboard.writeText(current);
    if (current === link.value) share.value = 'copied';
  } catch {
    if (current === link.value) share.value = 'manual';
  }
}
watch(
  () => route.path,
  () => {
    share.value = 'idle';
  },
);
</script>
<template>
  <div class="tools">
    <RouterLink :to="to" @click.capture="measure('navigate', 'content', navigationTarget(to))">
      <List :size="19" aria-hidden="true" />{{ label }}
    </RouterLink>
    <button type="button" @click="copyLink" aria-live="polite">
      <component :is="share === 'copied' ? Check : Link2" :size="19" aria-hidden="true" />
      {{ share === 'copied' ? 'Ссылка скопирована' : 'Скопировать ссылку' }}
    </button>
    <input
      v-if="share === 'manual'"
      readonly
      :aria-label="linkLabel"
      :value="link"
      @focus="($event.target as HTMLInputElement).select()"
    />
  </div>
</template>
<style scoped>
.tools,
.tools a,
.tools button {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.6rem;
}
.tools {
  justify-content: space-between;
  margin-bottom: clamp(1.25rem, 2.8vw, 3rem);
}
.tools a,
.tools button {
  min-height: 44px;
  font-size: 0.94rem;
  font-weight: 650;
}
.tools button:hover {
  color: var(--color-link);
}
.tools input {
  width: 100%;
  padding: 0.8rem;
  color: var(--color-text-primary);
  background: var(--color-surface-1);
  border: 1px solid var(--color-border-strong);
}
@media (max-width: 760px) {
  .tools {
    gap: 0 0.5rem;
  }
  .tools a,
  .tools button {
    font-size: 0.88rem;
  }
}
</style>
