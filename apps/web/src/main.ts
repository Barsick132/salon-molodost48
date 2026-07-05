import { createApp } from 'vue';
import { createPinia } from 'pinia';
import App from './App.vue';
import { router } from './router';
import './styles/main.css';
import './styles/admin.css';

const app = createApp(App);
// Pinia MUST be installed before any `useStore()` call — otherwise
// the store factory can't find an active Pinia and the resulting
// store has no `_s` (internal state) slot, which throws
// `Cannot read properties of undefined (reading '_s')` from the
// first ref access (this was the bug behind the black screen).
app.use(createPinia());
app.use(router);
app.mount('#app');

// Apply the saved accent color AFTER `createPinia()` so the store
// has an active hookup. We do it post-mount on purpose: the first
// paint already shows the hard-coded rose from tokens.css; once the
// store's `applyAccentColor()` watcher fires, the variable gets
// overwritten with the operator's chosen colour. Skipping the first
// rose flash would mean racing the bundle parse against the CSS
// load, which isn't worth a flicker-prevention hack.
import { applyAccentColor } from './utils/accent';
import { useSiteStore } from './stores/site';
const site = useSiteStore();
applyAccentColor(site.settings.accentColor);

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
