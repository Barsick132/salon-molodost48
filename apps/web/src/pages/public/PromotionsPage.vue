<script setup lang="ts">
import { computed, onMounted, ref, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import type { Promotions } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import ListingLinks from '@/components/public/ListingLinks.vue';
import PromotionDetailsView from '@/components/public/PromotionDetailsView.vue';
import PromotionsDisplay from '@/components/public/PromotionsDisplay.vue';
import NotFoundPage from '@/pages/NotFoundPage.vue';
import { usePageMeasurement } from '@/composables/useMeasurement';

const route = useRoute();
const site = useSiteStore();
const data = ref<Promotions>();
const state = ref<'loading' | 'ready' | 'missing' | 'failed'>('loading');
const offer = computed(() => data.value?.items.find((item) => item.id === route.params.id));
usePageMeasurement(() => {
  if (state.value !== 'ready') return null;
  if (!route.params.id) return { page: 'promotions' };
  return offer.value ? { page: 'promotion', target: offer.value.id } : null;
});
watchEffect((reset) => {
  const title = route.params.id ? offer.value?.title : data.value?.options.title;
  if (!title) return;
  document.title = title + ' — ' + site.settings.brand.name;
  reset(() => {
    document.title = site.settings.seo.title || site.settings.brand.name;
  });
});
async function load() {
  state.value = 'loading';
  try {
    data.value = await api<Promotions>('/promotions');
    state.value = 'ready';
  } catch (error) {
    state.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'failed';
  }
}
onMounted(load);
</script>

<template>
  <NotFoundPage v-if="state === 'missing' || (state === 'ready' && route.params.id && !offer)" />
  <div v-else class="promotions-page container">
    <div v-if="state === 'failed'" role="alert">
      Не удалось загрузить акции.
      <button type="button" class="site-action" @click="load">Повторить</button>
    </div>
    <p v-else-if="!data" role="status">Загружаем акции…</p>
    <template v-else-if="offer">
      <ListingLinks to="/promotions" label="Все акции" link-label="Ссылка на акцию" />
      <PromotionDetailsView :item="offer" />
    </template>
    <template v-else>
      <header>
        <h1>{{ data.options.title }}</h1>
        <p v-if="data.options.description">{{ data.options.description }}</p>
      </header>
      <PromotionsDisplay :items="data.items" />
    </template>
  </div>
</template>

<style scoped>
.promotions-page {
  padding-block: clamp(2rem, 4.6vw, 5rem) clamp(4rem, 7vw, 8rem);
  overflow-wrap: anywhere;
}
header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.4rem 3rem;
  margin-bottom: clamp(2rem, 4vw, 4.25rem);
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
</style>
