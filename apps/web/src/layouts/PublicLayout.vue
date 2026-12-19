<script setup lang="ts">
import { useSiteStore } from '@/stores/site';
import { nextTick, ref, watchEffect, onMounted, onBeforeUnmount } from 'vue';
import { RouterView, useRoute } from 'vue-router';
import SiteHeader from '@/components/public/SiteHeader.vue';
import SiteFooter from '@/components/public/SiteFooter.vue';
import AnalyticsConsent from '@/components/public/AnalyticsConsent.vue';
import { usePublicRefresh } from '@/composables/usePublicRefresh';
import { provideMeasurement } from '@/composables/useMeasurement';
import type { Choice } from '@/utils/measurement';

// Keep the booking widget off the admin entry point and out of the critical render path.
const site = useSiteStore();
function teamChange(e: StorageEvent) {
  if (e.key !== 'molodost-team-auth') return;
  site.settings.analyticsExcluded = true;
  void site.fetch(true);
}
onMounted(() => window.addEventListener('storage', teamChange));
onBeforeUnmount(() => window.removeEventListener('storage', teamChange));
usePublicRefresh((newDay) => {
  if (newDay) void site.fetch(true);
});
// A query alone cannot change consent on the live site. In Sites the preview has no tracker.
const route = useRoute();
const preview =
  route.query.preview === 'analytics' &&
  !!document.head.querySelector('meta[name="robots"][data-sites-staging]');
const measurement = provideMeasurement(
  () =>
    !preview && site.settings.loaded && !site.error && site.settings.analyticsExcluded === false,
  () => site.settings.googleAnalyticsId,
);
const { enabled, googleId, choice } = measurement;
function choose(value: Exclude<Choice, null>) {
  if (preview) choice.value = value;
  else measurement.choose(value);
}
const settings = ref<HTMLDialogElement>();
const showingSettings = ref(false);
async function showSettings() {
  showingSettings.value = true;
  await nextTick();
  settings.value?.showModal();
}
watchEffect(() => {
  if (!site.settings.loaded || !/^https:\/\/dikidi\.ru\/#widget=\d+$/.test(site.settings.cta.url))
    return;
  if (document.getElementById('dikidi-widget')) return;
  const script = document.createElement('script');
  script.id = 'dikidi-widget';
  script.src = 'https://dikidi.ru/assets/js/widget_record/widget2.min.js?v=1773811740';
  script.async = true;
  document.head.appendChild(script);
});
</script>

<template>
  <div v-if="site.error" class="container" role="alert">
    <p>Не удалось загрузить настройки сайта.</p>
    <button class="site-action" @click="site.fetch(true)">Повторить</button>
  </div>
  <template v-else-if="site.settings.loaded">
    <SiteHeader />
    <main>
      <RouterView />
    </main>
    <SiteFooter>
      <button v-if="enabled || preview" type="button" class="preferences" @click="showSettings">
        Настройки аналитики
      </button>
    </SiteFooter>
    <AnalyticsConsent
      v-if="(enabled || preview) && !choice"
      :key="googleId"
      class="consent-bar"
      :preview="preview"
      :google="preview || !!googleId"
      @choose="choose"
      @settings="showSettings"
    />
    <dialog
      v-if="(enabled || preview) && showingSettings"
      ref="settings"
      aria-label="Настройки аналитики"
      @click.self="settings?.close()"
      @close="showingSettings = false"
    >
      <AnalyticsConsent
        :key="googleId"
        :preview="preview"
        :google="preview || !!googleId"
        :choice="choice"
        @choose="
          choose($event);
          settings?.close();
        "
      />
      <button type="button" class="close" @click="settings?.close()">Закрыть</button>
    </dialog>
  </template>
</template>

<style scoped>
/* Keep its own space after the footer, even when the visitor leaves it open. */
.consent-bar {
  position: sticky;
  bottom: 0;
  z-index: 20;
  flex: none;
  max-height: 50vh;
  max-height: 50dvh;
  overflow-y: auto;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border-top: 1px solid var(--color-border);
  box-shadow: 0 -4px 20px rgb(0 0 0 / 8%);
}
.preferences,
.close {
  min-height: 44px;
  text-decoration: underline;
  text-underline-offset: 0.25em;
}
.preferences:hover {
  color: var(--on-footer);
}
dialog {
  margin: auto;
  width: min(92%, 34rem);
  background: var(--color-surface-1);
  color: var(--color-text-primary);
  border: 1px solid var(--color-border);
  border-radius: 1rem;
}
dialog::backdrop {
  background: rgb(0 0 0 / 56%);
}
dialog :deep(.container) {
  display: grid;
  gap: 1rem;
  padding: 1.3rem;
}
dialog :deep(.actions button) {
  flex: 1;
}
.close {
  width: 100%;
  margin-bottom: 0.5rem;
}
</style>
