<script setup lang="ts">
import { useSiteStore } from '@/stores/site';
import { watchEffect } from 'vue';
import { RouterView } from 'vue-router';
import SiteHeader from '@/components/public/SiteHeader.vue';
import SiteFooter from '@/components/public/SiteFooter.vue';

// Keep the booking widget off the admin entry point and out of the critical render path.
const site = useSiteStore();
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
    <SiteFooter />
  </template>
</template>
