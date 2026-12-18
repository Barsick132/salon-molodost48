import type { InitialPage } from '@molodost/shared';
import type { InjectionKey } from 'vue';

export const initialPageKey: InjectionKey<() => InitialPage | undefined> = Symbol('initial-page');

export function readInitialPage(): InitialPage | undefined {
  const element = document.querySelector('script#initial-page[type="application/json"]');
  if (!element) return;
  element.remove();
  try {
    const data: InitialPage = JSON.parse(element.textContent || '');
    const path = location.pathname.replace(/\/$/, '') || '/';
    if (
      data.path !== path ||
      !data.settings?.pages ||
      !data.settings.contact ||
      !data.settings.brand
    )
      return;
    return data;
  } catch {
    // A missing or incompatible document falls back to the normal API.
    return;
  }
}
