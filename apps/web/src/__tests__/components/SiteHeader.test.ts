import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import { nextTick } from 'vue';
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

  const w = mount(SiteHeader, { attachTo: document.body, global: { plugins: [router] } });

  // Seed the site store so computed-driven nav link visibility works.
  const site = useSiteStore();
  const partial = makeEmptyTestSiteSettings();
  partial.pages.servicesEnabled = opts.servicesEnabled ?? true;
  partial.pages.servicesInNavEnabled = opts.servicesInNavEnabled ?? true;
  site.settings = partial as SiteSettings;
  return router.push({ name: 'home' }).then(() => w);
}

describe('web/components/public/SiteHeader', () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('starts in system mode, reflects the selection and can return to system mode', async () => {
    const w = await mountHeader();
    const toggle = w.get('button[aria-label="Тема сайта"]');
    await toggle.trigger('click');
    const choices = w.findAll('[role="option"]');
    expect(choices.map((option) => option.text())).toEqual([
      'Системная Как на устройстве',
      'Светлая',
      'Тёмная',
    ]);
    expect(choices[0]!.attributes('aria-selected')).toBe('true');
    expect(toggle.attributes('aria-description')).toBe('Системная');
    await choices[2]!.trigger('click');
    expect(toggle.attributes('aria-expanded')).toBe('false');
    expect(document.activeElement).toBe(toggle.element);
    await toggle.trigger('click');
    expect(w.get('[aria-selected=true]').text()).toBe('Тёмная');
    expect(toggle.attributes('aria-description')).toBe('Тёмная');
    await w.findAll('[role="option"]')[0]!.trigger('click');
    expect(toggle.attributes('title')).toContain('Системная');
    w.unmount();
  });

  it('navigates with the keyboard and cancels without changing the theme', async () => {
    const w = await mountHeader();
    const toggle = w.get('button[aria-label="Тема сайта"]');
    await toggle.trigger('keydown', { key: 'ArrowDown' });
    await nextTick();
    const choices = w.findAll('[role="option"]');
    expect(document.activeElement).toBe(choices[0]!.element);
    await choices[0]!.trigger('keydown', { key: 'ArrowUp' });
    expect(document.activeElement).toBe(choices[2]!.element);
    await choices[2]!.trigger('keydown', { key: 'Escape' });
    expect(document.activeElement).toBe(toggle.element);
    expect(toggle.attributes('title')).toContain('Системная');
    expect(w.find('[role="listbox"]').exists()).toBe(false);
    w.unmount();
  });

  it('does not overlap the mobile menu and closes when clicking away', async () => {
    const w = await mountHeader();
    const toggle = w.get('button[aria-label="Тема сайта"]');
    await w.get('.burger').trigger('click');
    expect(w.find('#mobile-nav').exists()).toBe(true);
    await toggle.trigger('click');
    expect(w.find('#mobile-nav').exists()).toBe(false);
    expect(w.find('[role="listbox"]').exists()).toBe(true);
    document.body.click();
    await nextTick();
    expect(w.find('[role="listbox"]').exists()).toBe(false);
    w.unmount();
  });

  it('only tints the built-in mark and preserves uploaded artwork', async () => {
    const w = await mountHeader();
    const site = useSiteStore();
    site.settings.logoUrl = '/images/mark.svg';
    await nextTick();
    expect(w.find('.brand__logo-mark').exists()).toBe(true);
    site.settings.logoUrl = '/media/custom.svg';
    await nextTick();
    expect(w.find('.brand__logo-mark').exists()).toBe(false);
    expect(w.get('.brand img').attributes('src')).toBe('/media/custom.svg');
    w.unmount();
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

  it('follows the module in both menus even if the old navigation setting was off', async () => {
    const w = await mountHeader({ servicesEnabled: true, servicesInNavEnabled: false });
    await w.get('.burger').trigger('click');
    const links = () => w.findAll('nav a[href="/services"]');
    expect(links()).toHaveLength(2);
    const site = useSiteStore();
    site.settings.pages.homeServicesSectionEnabled = false;
    await nextTick();
    expect(links()).toHaveLength(2);
    site.settings.pages.servicesEnabled = false;
    await nextTick();
    expect(links()).toHaveLength(0);
    w.unmount();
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
