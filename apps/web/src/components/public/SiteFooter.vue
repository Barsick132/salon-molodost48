<script setup lang="ts">
import { phoneToTel } from '@/utils/phone';
import BookingLink from './BookingLink.vue';
import { computed } from 'vue';
import { useSiteStore } from '@/stores/site';
import { DEFAULT_WORKING_HOURS, formatWorkingHours } from '@molodost/shared';

const site = useSiteStore();
const phones = computed(() => site.settings.contact.phones.filter(Boolean));
// Prefer the API's pre-formatted string ("Ежедневно 10:00–20:00" or
// "пн-пт 10:00–20:00, сб-вс выходной"). If the field is missing for
// any reason (older cache, partial response, etc.) we compute it
// client-side from the structured schedule — never render the raw
// JSON shape, which would expose the implementation to a visitor.
const hours = computed(() => {
  const display = site.settings.contact.workingHoursDisplay;
  if (display && typeof display === 'string') return display;
  if (typeof site.settings.contact.workingHours === 'string')
    return site.settings.contact.workingHours;
  return formatWorkingHours(site.settings.contact.workingHours ?? DEFAULT_WORKING_HOURS);
});
const socials = computed(() => {
  const raw = site.settings.contact.socials || {};
  return Object.entries(raw).filter(([, url]) => !!url);
});
</script>

<template>
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <h3>{{ site.settings.brand.name }}</h3>
          <p class="footer-tag">{{ site.settings.brand.tagline }}</p>
          <p class="footer-addr">{{ site.settings.contact.address }}</p>
        </div>

        <div
          class="footer-col"
          v-if="phones.length || site.settings.contact.email || socials.length"
        >
          <h4>Контакты</h4>
          <div class="footer-list">
            <a v-for="p in phones" :key="p" :href="phoneToTel(p)" class="footer-link">{{ p }}</a>
            <a
              v-if="site.settings.contact.email"
              :href="`mailto:${site.settings.contact.email}`"
              class="footer-link"
              >{{ site.settings.contact.email }}</a
            >
          </div>
          <div v-if="socials.length" class="footer-socials">
            <a
              v-for="[key, url] in socials"
              :key="key"
              :href="url"
              target="_blank"
              rel="noopener"
              class="footer-social"
              :aria-label="key"
              >{{ key }}</a
            >
          </div>
        </div>

        <div class="footer-col">
          <h4>Часы работы</h4>
          <p class="footer-hours">{{ hours }}</p>
        </div>

        <BookingLink v-if="site.settings.cta.showInFooter" />
      </div>

      <div class="footer-bottom">
        <span>© {{ new Date().getFullYear() }} {{ site.settings.brand.name }}</span>
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  padding: 3.5rem 0 2rem;
  background: var(--color-footer);
  color: var(--on-footer);
}
.site-footer :focus-visible {
  outline-color: var(--on-footer);
}
.footer-grid {
  display: flex;
  justify-content: space-between;
  gap: 2rem;
  flex-wrap: wrap;
  align-items: flex-start;
}
.footer-grid > * {
  max-width: 20rem;
  overflow-wrap: anywhere;
}
.footer-brand h3 {
  font: 600 2.4rem/1 var(--display);
  margin-bottom: 0.75rem;
}
.footer-grid h4 {
  font-size: 1rem;
  margin: 0.65rem 0 1rem;
}
.footer-list,
.footer-brand,
.footer-socials {
  display: grid;
  gap: 0.4rem;
}
.footer-socials {
  margin-top: 0.75rem;
  grid-auto-flow: column;
  justify-content: start;
  gap: 1rem;
}
.footer-hours,
.footer-tag,
.footer-addr,
.footer-bottom {
  color: var(--color-footer-muted);
}
.footer-link:hover,
.footer-social:hover {
  text-decoration: underline;
  color: var(--on-footer);
}
.site-footer .site-action {
  background: var(--on-footer);
  color: var(--color-footer);
}
.site-footer .site-action:hover {
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--on-footer) 24%, transparent);
}
.footer-bottom {
  border-top: 1px solid color-mix(in srgb, var(--on-footer) 22%, transparent);
  margin-top: 2.5rem;
  padding-top: 1.6rem;
  font-size: 0.9rem;
}
@media (max-width: 650px) {
  .footer-grid {
    flex-direction: column;
  }
  .footer-grid > * {
    max-width: 100%;
  }
}
</style>
