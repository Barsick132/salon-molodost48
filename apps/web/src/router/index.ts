import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router';
import { teamStart } from '@molodost/shared';
import { canonicalPath } from '@/utils/publicRoutes';
import PublicLayout from '@/layouts/PublicLayout.vue';
import AdminLayout from '@/layouts/AdminLayout.vue';

const routes: RouteRecordRaw[] = [
  {
    path: '/',
    component: PublicLayout,
    children: [
      { path: '', name: 'home', component: () => import('@/pages/public/HomePage.vue') },
      {
        path: 'services/:slug([a-z0-9-]+)?',
        name: 'services',
        component: () => import('@/pages/public/ServicesPage.vue'),
      },
      {
        path: 'gallery',
        name: 'gallery',
        component: () => import('@/pages/public/GalleryPage.vue'),
      },
      {
        path: 'promotions/:id?',
        name: 'promotions',
        component: () => import('@/pages/public/PromotionsPage.vue'),
      },
      {
        path: 'products/:id?',
        name: 'products',
        component: () => import('@/pages/public/ProductsPage.vue'),
      },
      {
        path: 'vacancies/:id?',
        name: 'vacancies',
        component: () => import('@/pages/public/VacanciesPage.vue'),
      },
      {
        path: 'contacts',
        name: 'contacts',
        component: () => import('@/pages/public/ContactsPage.vue'),
      },
    ],
  },
  {
    path: '/admin/invite',
    name: 'admin-invite',
    component: () => import('@/pages/admin/LoginPage.vue'),
    meta: { layout: 'blank' },
  },
  {
    path: '/admin/login',
    name: 'admin-login',
    component: () => import('@/pages/admin/LoginPage.vue'),
    meta: { layout: 'blank' },
  },
  {
    path: '/admin',
    component: AdminLayout,
    meta: { requiresAuth: true },
    children: [
      { path: '', redirect: '/admin/services' },
      {
        path: 'team',
        name: 'admin-team',
        component: () => import('@/pages/admin/TeamPage.vue'),
      },
      {
        path: 'services',
        name: 'admin-services',
        component: () => import('@/pages/admin/ServicesPage.vue'),
      },
      {
        path: 'blocks',
        name: 'admin-blocks',
        component: () => import('@/pages/admin/BlocksPage.vue'),
      },
      {
        path: 'gallery',
        name: 'admin-gallery',
        component: () => import('@/pages/admin/GalleryPage.vue'),
      },
      {
        path: 'promotions',
        name: 'admin-promotions',
        component: () => import('@/pages/admin/PromotionsPage.vue'),
      },
      {
        path: 'products',
        name: 'admin-products',
        component: () => import('@/pages/admin/ProductsPage.vue'),
      },
      {
        path: 'vacancies',
        name: 'admin-vacancies',
        component: () => import('@/pages/admin/VacanciesPage.vue'),
      },
      {
        path: 'analytics',
        name: 'admin-analytics',
        component: () => import('@/pages/admin/AnalyticsPage.vue'),
      },
      {
        path: 'settings',
        name: 'admin-settings',
        component: () => import('@/pages/admin/SettingsPage.vue'),
      },
    ],
  },
  {
    path: '/:catchAll(.*)*',
    name: 'not-found',
    component: () => import('@/pages/NotFoundPage.vue'),
  },
];

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior(to, _from, savedPosition) {
    if (to.name === 'services' && !to.params.slug && to.hash.startsWith('#cat-')) return false;
    if (savedPosition) return savedPosition;
    return { top: 0 };
  },
});

router.beforeEach(async (to) => {
  const path = canonicalPath(to.path);
  if (path !== to.path) return { path, query: to.query, hash: to.hash, replace: true };
  if (to.meta.requiresAuth) {
    const authStore = useAuthStore();
    if (!authStore.isAuthenticated || import.meta.env.MODE === 'sites') {
      await authStore.check();
    }
    if (!authStore.isAuthenticated) {
      return { name: 'admin-login', query: { redirect: to.fullPath } };
    }
    const section = String(to.name).replace(/^admin-/, '');
    if (!authStore.canOpen(section))
      return { path: teamStart(authStore.user!.role), replace: true };
  }
  return true;
});

import { useAuthStore } from '@/stores/auth';
