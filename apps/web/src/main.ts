import { createApp, watchEffect } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import { useSiteStore } from './stores/site';
import { initialPageKey, readInitialPage } from './utils/initialPage';
import { installSeo } from './utils/seo';
import { installTheme } from './utils/theme';
import './styles/main.css';
import './styles/admin.css';

const app = createApp(App);
app.use(createPinia());
app.onUnmount(installSeo(router));
app.use(router);

const site = useSiteStore();
app.onUnmount(installTheme());
let initial = readInitialPage();
if (initial) {
  site.settings = { ...initial.settings, loaded: true };
  app.provide(initialPageKey, () => initial);
} else {
  void site.fetch();
}

// The initial HTML is server-rendered. Keep the open tab in sync with
// edits too, including the case where the owner removes the icon.
watchEffect(() => {
  const { loaded, faviconUrl } = site.settings;
  if (!loaded || site.error) return;

  let icon = document.querySelector<HTMLLinkElement>('link[rel~="icon"]');
  if (!faviconUrl) {
    icon?.remove();
    return;
  }
  if (!icon) {
    icon = document.createElement('link');
    icon.rel = 'icon';
    document.head.appendChild(icon);
  }
  icon.removeAttribute('type');
  if (icon.getAttribute('href') !== faviconUrl) icon.href = faviconUrl;
});

// Preserve the server document during lazy route loading. The initial components
// synchronously consume their public data. Later visits must fetch a fresh snapshot.
void router.isReady().then(() => {
  app.mount('#app');
  initial = undefined;
});
