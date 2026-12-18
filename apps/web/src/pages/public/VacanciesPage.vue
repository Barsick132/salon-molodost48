<script setup lang="ts">
import { computed, onMounted, ref, watch, watchEffect } from 'vue';
import { useRoute } from 'vue-router';
import { ArrowLeft, ArrowUpRight, Check, Link2 } from '@lucide/vue';
import type { Vacancies } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import VacancyFacts from '@/components/public/VacancyFacts.vue';
import VacancyDetailsView from '@/components/public/VacancyDetailsView.vue';
import NotFoundPage from '@/pages/NotFoundPage.vue';

const route = useRoute();
const site = useSiteStore();
const data = ref<Vacancies>();
const state = ref<'loading' | 'ready' | 'missing' | 'failed'>('loading');
const job = computed(() => data.value?.items.find((item) => item.id === route.params.id));
const share = ref<'idle' | 'copied' | 'manual'>('idle');
const link = computed(() => new URL(route.path, window.location.origin).href);
watchEffect((reset) => {
  const title = job.value?.title || (!route.params.id && data.value?.options.title);
  if (!title) return;
  document.title = title + ' — ' + site.settings.brand.name;
  reset(() => {
    document.title = site.settings.seo.title || site.settings.brand.name;
  });
});

async function copyLink() {
  const current = link.value;
  try {
    await navigator.clipboard.writeText(current);
    if (current === link.value) share.value = 'copied';
  } catch {
    if (current === link.value) share.value = 'manual';
  }
}
watch(
  () => route.params.id,
  () => {
    share.value = 'idle';
  },
);

async function load() {
  state.value = 'loading';
  try {
    data.value = await api<Vacancies>('/vacancies');
    state.value = 'ready';
  } catch (error) {
    state.value = error instanceof ApiError && error.status === 404 ? 'missing' : 'failed';
  }
}
onMounted(load);
</script>

<template>
  <NotFoundPage v-if="state === 'missing' || (state === 'ready' && route.params.id && !job)" />
  <div v-else class="careers container">
    <div v-if="state === 'failed'" role="alert" class="failed">
      Не удалось загрузить вакансии.
      <button type="button" class="site-action" @click="load">Повторить</button>
    </div>
    <p v-else-if="!data" role="status">Загружаем вакансии…</p>
    <template v-else-if="job">
      <div class="tools">
        <RouterLink to="/vacancies">
          <ArrowLeft :size="19" aria-hidden="true" />Все вакансии
        </RouterLink>
        <button type="button" @click="copyLink" aria-live="polite">
          <component :is="share === 'copied' ? Check : Link2" :size="19" aria-hidden="true" />
          {{ share === 'copied' ? 'Ссылка скопирована' : 'Скопировать ссылку' }}
        </button>
        <input
          v-if="share === 'manual'"
          readonly
          aria-label="Ссылка на вакансию"
          :value="link"
          @focus="($event.target as HTMLInputElement).select()"
        />
      </div>
      <VacancyDetailsView :item="job" />
    </template>
    <template v-else>
      <header class="intro">
        <h1>
          {{ data.options.title }}<sup aria-hidden="true">{{ data.items.length }}</sup>
        </h1>
        <p v-if="data.options.description">{{ data.options.description }}</p>
      </header>
      <ul class="openings">
        <li v-for="(item, index) in data.items" :key="item.id">
          <RouterLink
            :to="'/vacancies/' + item.id"
            class="opening"
            :class="{ cover: index === 0 && item.imageUrl, illustrated: item.imageUrl }"
            :aria-labelledby="'role-' + item.id"
          >
            <div v-if="item.imageUrl" class="photo">
              <img
                :src="item.imageUrl"
                :alt="item.alt"
                :style="{ objectPosition: item.photoFocus }"
                :loading="index === 0 ? 'eager' : 'lazy'"
              />
            </div>
            <div class="summary">
              <h2 :id="'role-' + item.id">{{ item.title }}</h2>
              <VacancyFacts :item="item" />
              <p>{{ item.description }}</p>
              <span v-if="index === 0 && item.imageUrl" class="site-action">
                Подробнее <ArrowUpRight :size="20" aria-hidden="true" />
              </span>
            </div>
            <span v-if="index || !item.imageUrl" class="arrow" aria-hidden="true">
              <ArrowUpRight :size="26" />
            </span>
          </RouterLink>
        </li>
      </ul>
    </template>
  </div>
</template>

<style scoped>
.careers {
  padding-block: clamp(2rem, 4.6vw, 5rem) clamp(4rem, 7vw, 8rem);
  overflow-wrap: anywhere;
}
.intro {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1.4rem 3rem;
  margin-bottom: clamp(2rem, 4vw, 4.25rem);
}
.intro h1,
.cover h2 {
  font: 500 clamp(2.85rem, 7.8vw, 8rem)/1.12 var(--display);
  letter-spacing: -0.045em;
  text-transform: uppercase;
}
.intro sup {
  margin-left: 0.36em;
  font: 650 0.33em/1 var(--font-base);
  letter-spacing: -0.05em;
  vertical-align: top;
  position: relative;
  top: 0.35em;
  color: var(--color-link);
}
.intro p {
  max-width: 39ch;
  white-space: pre-line;
  font-size: clamp(1.05rem, 1.5vw, 1.4rem);
  line-height: 1.52;
  text-wrap: pretty;
}
.openings {
  list-style: none;
}
.opening {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: clamp(1.75rem, 4.4vw, 5rem);
  border-top: 1px solid var(--color-border);
  padding-block: clamp(1.6rem, 3vw, 3.3rem);
  color: var(--color-text-primary);
}
.opening.illustrated {
  grid-template-columns: 22% minmax(0, 1fr) auto;
}
.opening.cover {
  grid-template-columns: 46% minmax(0, 1fr);
  background: var(--color-surface-1);
  border: none;
  padding-block: 0;
  margin-bottom: clamp(2rem, 4vw, 4.25rem);
}
.photo {
  position: relative;
  aspect-ratio: 1.4;
  width: 100%;
  overflow: hidden;
}
.cover .photo {
  aspect-ratio: auto;
  align-self: stretch;
  min-height: clamp(22rem, 37vw, 38rem);
}
.photo img {
  position: absolute;
  inset: 0;
  object-fit: cover;
  width: 100%;
  height: 100%;
  transition: transform 0.75s var(--ease-out);
}
.summary {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 1.1rem;
}
.cover .summary {
  padding: clamp(2.25rem, 4vw, 5rem) clamp(1.5rem, 4vw, 5rem) clamp(2.25rem, 4vw, 5rem) 0;
  gap: 1.4rem;
}
h2 {
  font-size: clamp(1.65rem, 3vw, 3.1rem);
  letter-spacing: -0.045em;
  text-wrap: balance;
}
.cover h2 {
  font-size: clamp(2.65rem, 4.8vw, 5.35rem);
}
.summary p {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  max-width: 62ch;
  color: var(--color-text-secondary);
  line-height: 1.6;
}
.cover p {
  -webkit-line-clamp: 4;
  font-size: clamp(1rem, 1.27vw, 1.17rem);
}
.cover .site-action {
  justify-self: start;
  margin-top: 0.65rem;
}
.arrow {
  display: grid;
  width: 3.8rem;
  aspect-ratio: 1;
  place-items: center;
  border-radius: 50%;
  border: 1px solid var(--color-border-strong);
  transition:
    background-color 0.2s,
    color 0.2s,
    transform 0.28s var(--ease-out);
}
.opening:is(:hover, :focus-visible) .photo img {
  transform: scale(1.055);
}
.opening:is(:hover, :focus-visible) .arrow {
  background: var(--accent);
  color: var(--on-accent);
  border-color: transparent;
  transform: rotate(10deg);
}
.opening:is(:hover, :focus-visible) .site-action {
  background: var(--color-accent-hover);
  transform: translateY(-2px);
}
.tools,
.tools a,
.tools button,
.failed {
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
  .opening.cover {
    grid-template-columns: minmax(0, 1fr);
    gap: 0;
  }
  .cover .photo {
    aspect-ratio: 1.32;
    min-height: 0;
  }
  .cover .summary {
    padding: clamp(1.2rem, 5.5vw, 2.1rem);
    gap: 1rem;
  }
  .cover h2 {
    font-size: clamp(2rem, 8vw, 3.4rem);
  }
  .opening:not(.cover) {
    grid-template-columns: minmax(0, 1fr) 2.5rem;
    align-items: start;
    gap: 1.15rem;
  }
  .opening:not(.cover) .photo {
    grid-column: 1 / -1;
    aspect-ratio: 2;
  }
  .arrow {
    width: 2.5rem;
  }
  .summary p {
    grid-column: 1 / -1;
  }
  .tools {
    gap: 0 0.5rem;
  }
  .tools a,
  .tools button {
    font-size: 0.88rem;
  }
}
</style>
