import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { createPinia, setActivePinia } from 'pinia';
import { createMemoryHistory, createRouter, type Router } from 'vue-router';
import SiteHeader from '../../components/public/SiteHeader.vue';
import { useSiteStore, type SiteSettings } from '../../stores/site.js';
import { makeEmptyTestSiteSettings } from '../fixtures/site-settings';

function mountHeader(
  opts: {
    servicesEnabled?: boolean;
    servicesInNavEnabled?: boolean;
  } = {},
) {
  // No-op router so SiteHeader's useRoute / useRouter resolve cleanly.
  const router: Router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'home', component: { template: '<div />' } },
      { path: '/services', name: 'services', component: { template: '<div />' } },
      { path: '/contacts', name: 'contacts', component: { template: '<div />' } },
    ],
  });

  const w = mount(SiteHeader, { global: { plugins: [router] } });

  // Seed the site store so computed-driven nav link visibility works.
  const site = useSiteStore();
  const partial = makeEmptyTestSiteSettings();
  partial.pages.servicesEnabled = opts.servicesEnabled ?? true;
  partial.pages.servicesInNavEnabled = opts.servicesInNavEnabled ?? true;
  site.settings = partial as SiteSettings;
  return router.push({ name: 'home' }).then(() => w);
}

describe('web/components/public/SiteHeader — nav link gating', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('renders all desktop nav links when servicesEnabled + servicesInNavEnabled', async () => {
    const w = await mountHeader({ servicesEnabled: true, servicesInNavEnabled: true });
    const navLinks = w.findAll('.nav-desktop a');
    expect(navLinks).toHaveLength(3);
    expect(navLinks.map(a => a.attributes('href'))).toEqual(['/', '/services', '/contacts']);
    expect(navLinks.some((a) => a.text() === 'Услуги')).toBe(true);
    expect(navLinks.some((a) => a.text() === 'Контакты')).toBe(true);
  });

  it('hides the Услуги link when servicesEnabled is false (even if nav flag is on)', async () => {
    const w = await mountHeader({ servicesEnabled: false, servicesInNavEnabled: true });
    const navLinks = w.findAll('.nav-desktop a');
    expect(navLinks.map(a => a.text())).toEqual(['Главная', 'Контакты']);
  });

  it('hides the Услуги link when only servicesInNavEnabled is false', async () => {
    const w = await mountHeader({ servicesEnabled: true, servicesInNavEnabled: false });
    const navLinks = w.findAll('.nav-desktop a');
    expect(navLinks.map(a => a.text())).toEqual(['Главная', 'Контакты']);
  });

  it('hides the Услуги link when both flags are false', async () => {
    const w = await mountHeader({ servicesEnabled: false, servicesInNavEnabled: false });
    const navLinks = w.findAll('.nav-desktop a');
    expect(navLinks.map(a => a.text())).toEqual(['Главная', 'Контакты']);
  });

  it('keeps Контакты visible across all configurations', async () => {
    for (const cfg of [
      { servicesEnabled: true, servicesInNavEnabled: true },
      { servicesEnabled: false, servicesInNavEnabled: false },
      { servicesEnabled: true, servicesInNavEnabled: false },
      { servicesEnabled: false, servicesInNavEnabled: true },
    ]) {
      const w = await mountHeader(cfg);
      const navLinks = w.findAll('.nav-desktop a');
      expect(navLinks.some((a) => a.text() === 'Контакты')).toBe(true);
    }
  });
});
