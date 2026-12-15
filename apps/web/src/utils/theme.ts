import { readonly, ref, watchEffect } from 'vue';
import type { Router } from 'vue-router';
import type { ThemeMode } from '@molodost/shared';
import { useSiteStore } from '@/stores/site';
import { paletteStyles } from './accent';

type Preference = ThemeMode | 'system';
const storageKey = 'molodost.theme';
const preference = ref<Preference>('system');

function parse(value: string | null): Preference {
  return value === 'dark' || value === 'light' ? value : 'system';
}

function setPreference(mode: Preference) {
  preference.value = mode;
  try {
    if (mode === 'system') localStorage.removeItem(storageKey);
    else localStorage.setItem(storageKey, mode);
  } catch {
    // Private browsing may forbid persistence. The current tab still works.
  }
}

export function useTheme() {
  return { preference: readonly(preference), setPreference };
}

export function installTheme(router: Router) {
  const root = document.documentElement;
  const site = useSiteStore();
  try {
    preference.value = parse(localStorage.getItem(storageKey));
  } catch {
    preference.value = 'system';
  }
  const sync = (event: StorageEvent) => {
    if (event.storageArea === localStorage && (event.key === storageKey || event.key === null)) {
      preference.value = parse(event.newValue);
    }
  };
  window.addEventListener('storage', sync);
  const sheet = document.getElementById('site-palettes') ?? document.createElement('style');
  if (!sheet.id) {
    sheet.id = 'site-palettes';
    document.head.appendChild(sheet);
  }
  const stopColors = watchEffect(() => {
    // Preserve the server-rendered palette until the real settings arrive.
    if (!sheet.textContent || (site.settings.loaded && !site.error)) {
      sheet.textContent = paletteStyles(site.settings);
    }
  });
  const stopTheme = watchEffect(() => {
    const route = router.currentRoute.value;
    const path = route.matched.length ? route.path : window.location.pathname;
    if (/^\/admin(?:\/|$)/i.test(path)) delete root.dataset.theme;
    else root.dataset.theme = preference.value;
  });
  return () => {
    window.removeEventListener('storage', sync);
    stopColors();
    stopTheme();
  };
}
