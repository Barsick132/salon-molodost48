import { readonly, ref, watchEffect } from 'vue';
import type { ThemeMode } from '@molodost/shared';
import { useSiteStore } from '@/stores/site';
import { paletteStyles } from './accent';

type Preference = ThemeMode | 'system';
const storageKey = 'molodost.theme';
const palettesKey = 'molodost.palettes.changed';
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

// Only signal a successful save. Each tab reads the validated settings from the server.
export function notifyPalettesSaved() {
  try {
    localStorage.setItem(palettesKey, String(Date.now()));
  } catch {
    // The saving tab also refreshes directly when storage is unavailable.
  }
}

export function installTheme() {
  const root = document.documentElement;
  const site = useSiteStore();
  let storage: Storage | undefined;
  try {
    storage = window.localStorage;
    preference.value = parse(storage.getItem(storageKey));
  } catch {
    preference.value = 'system';
  }
  const sync = (event: StorageEvent) => {
    if (!storage || event.storageArea !== storage) return;
    if (event.key === palettesKey) {
      void site.fetch(true);
    } else if (event.key === storageKey || event.key === null) {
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
  // The shared palette stylesheet resolves system mode via prefers-color-scheme.
  const stopTheme = watchEffect(() => {
    root.dataset.theme = preference.value;
  });
  return () => {
    window.removeEventListener('storage', sync);
    stopColors();
    stopTheme();
  };
}
