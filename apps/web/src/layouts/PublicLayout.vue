<script setup lang="ts">
import { onMounted } from 'vue';
import { RouterView } from 'vue-router';
import SiteHeader from '@/components/public/SiteHeader.vue';
import SiteFooter from '@/components/public/SiteFooter.vue';

// Keep the booking widget off the admin entry point and out of the critical render path.
onMounted(() => {
  if (document.getElementById('dikidi-widget')) return;
  const script = document.createElement('script');
  script.id = 'dikidi-widget';
  script.src = 'https://dikidi.ru/assets/js/widget_record/widget2.min.js?v=1773811740';
  script.async = true;
  document.head.appendChild(script);
});
</script>

<template>
  <SiteHeader />
  <main>
    <RouterView />
  </main>
  <SiteFooter />
</template>