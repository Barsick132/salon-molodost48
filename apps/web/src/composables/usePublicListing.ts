import { onBeforeUnmount, ref, shallowRef, watch } from 'vue';
import { useRoute } from 'vue-router';
import type { Products, Promotions, Vacancies } from '@molodost/shared';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { usePublicRefresh } from './usePublicRefresh';

type Listings = { products: Products; promotions: Promotions; vacancies: Vacancies };
export function usePublicListing<K extends keyof Listings>(section: K) {
  const route = useRoute();
  const site = useSiteStore();
  const state = ref<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const data = shallowRef<Listings[K]>();
  let active: AbortController | undefined;

  async function request(background: boolean) {
    active?.abort();
    active = new AbortController();
    const { signal } = active;
    if (!background) {
      state.value = 'loading';
      data.value = undefined;
    }
    try {
      const result = await api<Listings[K]>('/' + section, { signal, cache: 'no-store' });
      if (signal.aborted) return;
      data.value = result;
      site.settings[section] = { title: result.options.title };
      state.value = 'ready';
    } catch (error) {
      if (signal.aborted) return;
      data.value = undefined;
      if (error instanceof ApiError && error.status === 404) {
        site.settings[section] = null;
        state.value = 'missing';
      } else state.value = 'failed';
    }
  }
  const load = () => request(false);
  // List and detail share one route component. Clear the previous item before rendering.
  watch(
    () => route.path,
    () => {
      if (route.name === section) void load();
    },
    { immediate: true, flush: 'sync' },
  );
  usePublicRefresh((changed) => void request(!changed && state.value === 'ready'));
  onBeforeUnmount(() => active?.abort());
  return { state, data, load };
}
