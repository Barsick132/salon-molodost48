<script setup lang="ts">
import { phoneToTel } from '@/utils/phone';
import BookingLink from './BookingLink.vue';
import { computed } from 'vue';
import { useSiteStore } from '@/stores/site';
import FittedName from './FittedName.vue';
import { publicProfiles } from '@/utils/socials';
import SocialLinks from './SocialLinks.vue';
import { DEFAULT_WORKING_HOURS, formatWorkingHours } from '@molodost/shared';
import { useMeasure } from '@/composables/useMeasurement';

const measure = useMeasure();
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
const socials = computed(() => publicProfiles(site.settings.contact.socials));
</script>

<template>
  <footer class="site-footer">
    <div class="container">
      <div class="footer-grid">
        <div class="footer-brand">
          <h3 class="site-wordmark">
            <RouterLink
              to="/"
              class="footer-wordmark"
              @click.capture="measure('navigate', 'footer', 'home')"
            >
              <span
                v-if="site.settings.logoUrl === '/images/mark.svg'"
                class="footer-mark"
                aria-hidden="true"
              ></span>
              <img v-else-if="site.settings.logoUrl" :src="site.settings.logoUrl" alt="" />
              <FittedName :text="site.settings.brand.name" />
            </RouterLink>
          </h3>
          <p v-if="site.settings.brand.tagline" class="footer-tag">
            {{ site.settings.brand.tagline }}
          </p>
          <RouterLink
            v-if="site.settings.contact.address"
            to="/contacts"
            class="footer-addr"
            @click.capture="measure('navigate', 'footer', 'contacts')"
            >{{ site.settings.contact.address }}</RouterLink
          >
        </div>

        <div
          class="footer-col"
          v-if="phones.length || site.settings.contact.email || socials.length"
        >
          <h4>Контакты</h4>
          <div class="footer-list">
            <a
              v-for="p in phones"
              :key="p"
              :href="phoneToTel(p)"
              class="footer-link"
              @click.capture="measure('phone', 'footer')"
              >{{ p }}</a
            >
            <a
              v-if="site.settings.contact.email"
              :href="`mailto:${site.settings.contact.email}`"
              class="footer-link"
              @click.capture="measure('email', 'footer')"
              >{{ site.settings.contact.email }}</a
            >
          </div>
          <SocialLinks v-if="socials.length" class="footer-socials" :profiles="socials" compact />
        </div>

        <div class="footer-col">
          <h4>Часы работы</h4>
          <p class="footer-hours">{{ hours }}</p>
        </div>

        <BookingLink v-if="site.settings.cta.showInFooter" area="footer" />
      </div>

      <div class="footer-bottom">
        <span>© {{ new Date().getFullYear() }} {{ site.settings.brand.name }}</span>
        <slot />
      </div>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  --rule: color-mix(in srgb, var(--on-footer) 24%, transparent);
  padding: clamp(3rem, 5.5vw, 6rem) 0 2rem;
  border-top: 1px solid var(--rule);
  background: var(--color-footer);
  color: var(--on-footer);
  overflow-wrap: anywhere;
}
.site-footer :focus-visible {
  outline-color: var(--on-footer);
}
.footer-grid {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  align-items: flex-start;
  gap: 2rem;
}
.footer-grid > * {
  max-width: min(100%, 20rem);
}
.footer-brand {
  min-width: 0;
}
.footer-brand h3 {
  margin-bottom: 1rem;
}
.footer-wordmark {
  display: inline-flex;
  gap: 0.6rem;
  align-items: center;
  max-width: 100%;
}
.footer-wordmark img,
.footer-mark {
  width: 1.2em;
  height: 1.2em;
  object-fit: contain;
  flex: none;
}
.footer-mark {
  mask: url('/images/mark.svg') center / contain no-repeat;
  background: var(--accent);
  transition: transform 0.65s var(--ease-out);
}
.footer-wordmark:hover {
  color: inherit;
}
@media (prefers-reduced-motion: no-preference) {
  .footer-wordmark:hover .footer-mark {
    transform: rotate(90deg);
  }
}
.footer-grid h4 {
  font-weight: 600;
  font-size: 0.9375rem;
  margin: 0.55rem 0 1rem;
  color: var(--color-footer-muted);
}
.footer-list {
  display: grid;
  justify-items: start;
}
.footer-tag,
.footer-bottom {
  color: var(--color-footer-muted);
}
.footer-link,
.footer-addr {
  display: inline-flex;
  align-items: center;
  min-height: 2.25rem;
  max-width: 100%;
  font-weight: 550;
  text-underline-offset: 0.22em;
}
.footer-addr:hover,
.footer-link:hover {
  color: var(--on-footer);
  text-decoration: underline;
  text-decoration-color: var(--accent);
}
.site-footer .site-action {
  background: var(--on-footer);
  color: var(--color-footer);
}
.site-footer .site-action:hover {
  background: var(--accent);
  color: var(--on-accent);
}
.footer-bottom {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.25rem 1rem;
  border-top: 1px solid var(--rule);
  margin-top: clamp(2rem, 4.5vw, 4rem);
  padding-top: 1.6rem;
  font-size: 0.9rem;
}
@media (pointer: coarse) {
  .footer-link,
  .footer-addr {
    min-height: 44px;
  }
}
@media (max-width: 650px) {
  .footer-grid {
    flex-direction: column;
  }
  .footer-grid > * {
    max-width: 100%;
  }
  .footer-grid h4 {
    margin: 0 0 0.5rem;
  }
}
</style>
