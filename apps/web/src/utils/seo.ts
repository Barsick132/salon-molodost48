import { watchEffect } from 'vue';
import { START_LOCATION, type Router } from 'vue-router';
import { canonicalPath, availableLink } from './publicRoutes';
import { api } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import type { SeoMetadata } from '@/types/seo';

function meta(name: string, content: string | null, key: 'name' | 'property' = 'name') {
  const current = document.head.querySelector<HTMLMetaElement>(`meta[${key}="${name}"]`);
  if (content === null) {
    current?.remove();
    return;
  }
  const tag = current ?? document.createElement('meta');
  tag.setAttribute(key, name);
  tag.content = content;
  if (!current) document.head.append(tag);
}

function applyHead(head: SeoMetadata) {
  document.title = head.title;
  meta('description', head.description);
  meta('robots', head.robots);
  meta('google-site-verification', head.siteVerification);

  // Replace only the fields owned by the site. Never copy HTML or executable
  // scripts from the navigation response into the current document.
  document.head.querySelector('link[rel="canonical"]')?.remove();
  document.head.querySelector('#salon-schema')?.remove();
  const url = head.canonical;
  if (url) {
    const canonical = document.createElement('link');
    canonical.rel = 'canonical';
    canonical.href = url;
    document.head.append(canonical);
  }
  meta('og:url', url, 'property');
  meta('og:type', url ? 'website' : null, 'property');
  meta('og:locale', url ? 'ru_RU' : null, 'property');
  meta('og:site_name', url ? head.siteName : null, 'property');
  meta('og:title', url ? head.title : null, 'property');
  meta('og:description', url ? head.description : null, 'property');
  meta('og:image', head.image, 'property');
  if (head.structuredData) {
    const schema = document.createElement('script');
    schema.type = 'application/ld+json';
    schema.id = 'salon-schema';
    schema.textContent = JSON.stringify(head.structuredData).replaceAll('<', '\\u003c');
    document.head.append(schema);
  }
}

export function installSeo(router: Router) {
  const site = useSiteStore();
  const serverRobots = document.head.querySelector('meta[name="robots"]');
  const indexing = !serverRobots?.hasAttribute('data-site-noindex');
  const initialPath = window.location.pathname;
  let pending: AbortController | undefined;
  let retry: number | undefined;

  // The owner sees brand edits immediately. Standalone Vite also has a
  // useful tab title when running without the Sites document renderer.
  const stop = watchEffect(() => {
    const route = router.currentRoute.value;
    if (serverRobots && !route.meta.requiresAuth && route.name !== 'admin-login') return;
    const { loaded, seo, brand } = site.settings;
    if (!loaded || site.error) return;
    document.title = seo.title || brand.name;
    meta('description', seo.description || brand.tagline);
  });

  const remove = router.afterEach(async (to, from, failure) => {
    if (failure || !serverRobots) return;
    if (from === START_LOCATION && to.path === initialPath) return;
    if (to.path === from.path && to.name === from.name) return;
    pending?.abort();
    window.clearTimeout(retry);

    // Drop the previous URL and schema immediately, even if a request fails.
    const { brand, seo } = site.settings;
    const missing = to.name === 'not-found';
    const path = canonicalPath(to.path);
    // A slug/ID alone cannot prove that a detail page exists.
    const fallbackTitle =
      path === '/'
        ? seo.title || brand.name
        : path === '/contacts'
          ? 'Контакты — ' + brand.name
          : path === '/services'
            ? (site.settings.servicesSection.title || 'Услуги и цены') + ' — ' + brand.name
            : null;
    const known =
      !missing &&
      !to.meta.requiresAuth &&
      !!fallbackTitle &&
      availableLink(path, site.settings, window.location.origin);
    applyHead({
      title: missing
        ? 'Страница не найдена — ' + brand.name
        : (known && fallbackTitle) || seo.title || brand.name,
      description: missing ? '' : seo.description || brand.tagline,
      siteName: brand.name,
      robots: indexing && known ? 'index, follow' : 'noindex, nofollow',
      canonical: known ? window.location.origin + path : null,
      image: null,
      siteVerification: null,
      structuredData: null,
    });
    if (missing || to.meta.requiresAuth || to.name === 'admin-login') return;

    const controller = new AbortController();
    pending = controller;
    async function update(allowRetry: boolean) {
      try {
        const head = await api<SeoMetadata>('/seo', {
          query: { path: to.path },
          signal: controller.signal,
        });
        if (!controller.signal.aborted) applyHead(head);
      } catch {
        if (allowRetry && !controller.signal.aborted)
          retry = window.setTimeout(() => void update(false), 1000);
      }
    }
    await update(true);
  });

  return () => {
    stop();
    remove();
    window.clearTimeout(retry);
    pending?.abort();
  };
}
