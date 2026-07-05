import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import './styles/main.css';
import './styles/admin.css';

// Apply the saved accent color BEFORE mounting the app so the very
// first paint reflects it (no rose-only flash before the Pinia store
// hydrates). The store's own watcher keeps it in sync after that.
import { applyAccentColor } from './utils/accent';
import { useSiteStore } from './stores/site';
const site = useSiteStore();
applyAccentColor(site.settings.accentColor);

const app = createApp(App);
app.use(createPinia());
app.use(router);
app.mount('#app');

site.fetch().then(() => {
  // Apply dynamic favicon once the public site settings load. Until then the
  // static /favicon.svg in index.html stays in place — no broken tab icon.
  const url = site.settings.faviconUrl;
  if (!url) return;
  let link = document.querySelector("link[rel~='icon']") as HTMLLinkElement | null;
  if (!link) {
    link = document.createElement('link');
    link.rel = 'icon';
    document.head.appendChild(link);
  }
  link.type = url.endsWith('.svg') ? 'image/svg+xml' : 'image/png';
  link.href = url;
});
