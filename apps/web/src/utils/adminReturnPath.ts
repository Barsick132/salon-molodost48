import type { Router, LocationQueryRaw } from 'vue-router';

export function adminReturnPath(router: Router, target: unknown) {
  if (typeof target !== 'string' || !/^\/admin\/[a-z-]+\/?(?:\?|$)/.test(target)) return '/admin';
  const route = router.resolve(target);
  if (!route.meta.requiresAuth || !route.name) return '/admin';
  const query: LocationQueryRaw = {};
  if (route.name === 'admin-blocks') {
    const { focus, edit, add } = route.query;
    if (focus === 'catalogue') query.focus = focus;
    if (add === 'gallery') query.add = add;
    if (typeof edit === 'string' && /^[a-zA-Z0-9_-]{1,80}$/.test(edit)) query.edit = edit;
  }
  return router.resolve({ name: route.name, query }).fullPath;
}
