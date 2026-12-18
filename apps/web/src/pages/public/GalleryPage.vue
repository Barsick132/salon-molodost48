<script setup lang="ts">
import { computed, onMounted, onBeforeUnmount, ref } from 'vue';
import NotFoundPage from '@/pages/NotFoundPage.vue';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { isVideo } from '@/utils/gallery';
import type { Gallery } from '@molodost/shared';
import type { ServiceCategorySummary } from '@/types/services';
import WorksDisplay from '@/components/public/WorksDisplay.vue';
import { usePageMeasurement } from '@/composables/useMeasurement';

const missing = ref(false);
let active: AbortController | undefined;
onBeforeUnmount(() => active?.abort());
const site = useSiteStore();
const gallery = ref<Gallery>();
const measure = usePageMeasurement(() => (gallery.value ? { page: 'gallery' } : null));
const categories = ref<ServiceCategorySummary[]>([]);
const failed = ref(false);
const filter = ref('');
const media = ref('all');
const count = ref(18);
const groups = computed(() =>
  categories.value.filter(
    (c) => c.services.length && gallery.value?.items.some((i) => i.categoryId === c.id),
  ),
);
const subset = computed(() =>
  (gallery.value?.items ?? []).filter((i) => !filter.value || filter.value === i.categoryId),
);
const mixed = computed(() => subset.value.some(isVideo) && subset.value.some((i) => !isVideo(i)));
const visible = computed(() =>
  subset.value.filter(
    (i) => !mixed.value || media.value === 'all' || (media.value === 'video') === isVideo(i),
  ),
);
async function load() {
  active?.abort();
  active = new AbortController();
  const { signal } = active;
  failed.value = false;
  try {
    const result = await api<Gallery>('/gallery', { signal });
    if (signal.aborted) return;
    gallery.value = result;
    if (site.settings.pages.servicesEnabled && gallery.value.items.some((i) => i.categoryId)) {
      const data = await api<{ categories: ServiceCategorySummary[] }>('/services', {
        signal,
      }).catch(() => null);
      if (!signal.aborted) categories.value = data?.categories ?? [];
    }
  } catch (err) {
    if (signal.aborted) return;
    if (err instanceof ApiError && err.status === 404) missing.value = true;
    else failed.value = true;
  }
}
onMounted(load);
</script>
<template>
  <NotFoundPage v-if="missing" />
  <div v-else class="portfolio container">
    <template v-if="gallery">
      <h1>{{ gallery.options.title }}</h1>
      <p v-if="gallery.options.description">{{ gallery.options.description }}</p>
      <div class="filters" v-if="groups.length || mixed">
        <div class="groups" v-if="groups.length">
          <button
            v-for="group in [{ id: '', name: 'Все работы' }, ...groups]"
            :key="group.id"
            :aria-pressed="filter === group.id"
            @click.capture="measure('galleryFilter', 'gallery')"
            @click="
              filter = group.id;
              media = 'all';
              count = 18;
            "
          >
            {{ group.name }}
          </button>
        </div>
        <div v-if="mixed" class="types">
          <button
            v-for="(label, key) in { all: 'Все', photo: 'Фото', video: 'Видео' }"
            :key="key"
            :aria-pressed="media === key"
            @click.capture="measure('galleryFilter', 'gallery')"
            @click="
              media = key;
              count = 18;
            "
          >
            {{ label }}
          </button>
        </div>
      </div>
      <WorksDisplay
        :key="filter + media"
        :items="visible.slice(0, count)"
        layout="grid"
        :show-titles="gallery.options.showTitles"
        :show-descriptions="gallery.options.showDescriptions"
        :categories="groups"
      />
      <button
        v-if="visible.length > count"
        class="site-action"
        @click.capture="measure('moreWorks', 'gallery')"
        @click="count += 18"
      >
        Показать ещё
      </button>
    </template>
    <div v-else-if="failed" role="alert">
      Не удалось загрузить работы. <button class="site-action" @click="load">Повторить</button>
    </div>
    <p v-else role="status">Загружаем работы…</p>
  </div>
</template>
<style scoped>
.portfolio {
  overflow-wrap: anywhere;
  padding-block: clamp(2.5rem, 6vw, 6rem);
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: clamp(1.4rem, 3vw, 3.5rem);
}
h1 {
  font: 500 clamp(2.8rem, 7.8vw, 8rem)/1.12 var(--display);
  letter-spacing: -0.045em;
  text-transform: uppercase;
}
p {
  font-size: clamp(1rem, 1.3vw, 1.25rem);
  max-width: 42rem;
  white-space: pre-line;
}
.filters,
.groups,
.types {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  flex-wrap: wrap;
}
.filters {
  justify-content: space-between;
  row-gap: 1rem;
}
.groups button,
.types button {
  min-height: 44px;
  padding: 0.45rem 1.1rem;
  border: 1px solid var(--color-border);
  border-radius: 2rem;
  font-weight: 600;
  transition: background 0.2s;
}
.groups button:hover {
  border-color: currentColor;
}
.groups button[aria-pressed='true'] {
  background: var(--color-text-primary);
  color: var(--color-bg);
}
.types {
  gap: 1.35rem;
}
.types button {
  border: 0;
  padding: 0.45rem 0;
  border-radius: 0;
  border-bottom: 2px solid transparent;
}
.types button[aria-pressed='true'] {
  border-color: var(--accent);
}
.site-action {
  justify-self: center;
}
</style>
