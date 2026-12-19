<script setup lang="ts">
import { MapPin } from '@lucide/vue';
import { computed, ref, defineAsyncComponent } from 'vue';
import RouteDialog from '@/components/public/RouteDialog.vue';
import { destination, location } from '@/components/map/geometry';
import { mapEmbedUrl, useSiteStore } from '@/stores/site';
import { phoneToTel } from '@/utils/phone';
import { publicProfiles } from '@/utils/socials';
import SocialLinks from '@/components/public/SocialLinks.vue';
import { usePageMeasurement } from '@/composables/useMeasurement';

const SalonMap = defineAsyncComponent(() => import('@/components/map/SalonMap.vue'));
const measure = usePageMeasurement(() => ({ page: 'contacts' }));
const site = useSiteStore();
const contact = computed(() => site.settings.contact);
const phones = computed(() => contact.value.phones.filter(phoneToTel));
const networks = computed(() => publicProfiles(contact.value.socials));
const mapIframeSrc = computed(() =>
  mapEmbedUrl(site.settings.map, site.settings.brand.name, contact.value.address),
);
const district = computed(() => location(site.settings.map, contact.value.address));
const routeDialog = ref<InstanceType<typeof RouteDialog>>();
function showRoute() {
  measure('routeDialog', 'contacts');
  routeDialog.value?.open();
}
</script>

<template>
  <div class="contact-page container">
    <h1>Контакты</h1>
    <div class="contact-grid" :class="{ 'contact-grid--compact': !mapIframeSrc && !district }">
      <div class="contact-card">
        <section v-if="contact.address" class="location">
          <h2>Адрес</h2>
          <p class="address">{{ contact.address }}</p>
          <button class="site-action route-btn" @click="showRoute">
            <MapPin :size="18" aria-hidden="true" />
            Как проехать?
          </button>
        </section>
        <section v-if="contact.workingHoursDisplay">
          <h2>Часы работы</h2>
          <p class="working-hours">{{ contact.workingHoursDisplay }}</p>
        </section>
        <section v-if="phones.length">
          <h2>Телефоны</h2>
          <ul class="phones">
            <li v-for="phone in phones" :key="phone">
              <a :href="phoneToTel(phone)" @click.capture="measure('phone', 'contacts')">{{
                phone
              }}</a>
            </li>
          </ul>
        </section>
        <section v-if="contact.email">
          <h2>Электронная почта</h2>
          <a
            :href="'mailto:' + contact.email"
            class="email"
            @click.capture="measure('email', 'contacts')"
            >{{ contact.email }}</a
          >
        </section>
        <section v-if="networks.length">
          <h2>Мы в соцсетях</h2>
          <SocialLinks class="socials" :profiles="networks" />
        </section>
      </div>
      <div v-if="district" class="map-wrap district-wrap">
        <SalonMap
          :config="district"
          :brand="site.settings.brand.name"
          :logo="site.settings.logoUrl"
          @route="showRoute"
        />
      </div>
      <div v-else-if="mapIframeSrc" class="map-wrap">
        <iframe
          :src="mapIframeSrc"
          referrerpolicy="no-referrer"
          title="Карта проезда"
          allowfullscreen
        />
      </div>
    </div>
    <RouteDialog
      ref="routeDialog"
      :address="contact.address"
      :destination="district ? destination(district) : undefined"
    />
  </div>
</template>

<style scoped>
.contact-page {
  padding-block: clamp(2.5rem, 5vw, 5.5rem) clamp(3rem, 7vw, 7rem);
  color: var(--color-text-primary);
}
h1 {
  font: 500 clamp(3.5rem, 7vw, 7.5rem)/1.06 var(--display);
  letter-spacing: -0.035em;
  text-transform: uppercase;
}
h1 {
  margin-bottom: clamp(2rem, 3.7vw, 4rem);
}
.contact-grid {
  display: grid;
  grid-template-columns: minmax(0, 37fr) minmax(0, 58fr);
  gap: 5vw;
}
.contact-card {
  display: grid;
  align-content: start;
  overflow-wrap: anywhere;
  border-top: 1px solid currentColor;
}
.contact-card section {
  padding-block: clamp(1.25rem, 2.3vw, 2rem);
  border-bottom: 1px solid var(--color-border);
}
.contact-card section:last-child {
  border: none;
  padding-bottom: 0;
}
.contact-card h2 {
  font: 600 0.9375rem/1.4 var(--font-base);
  color: var(--color-text-secondary);
  margin-bottom: 0.5rem;
}
.contact-card p,
.contact-card .phones,
.contact-card a {
  font-size: clamp(1.125rem, 1.55vw, 1.4rem);
  font-weight: 550;
  letter-spacing: -0.025em;
  line-height: 1.45;
}
.contact-card .phones {
  display: flex;
  gap: 0 1.35rem;
  flex-wrap: wrap;
  list-style: none;
}
.contact-card .address {
  font-size: clamp(1.7rem, 2.6vw, 2.9rem);
  letter-spacing: -0.04em;
  line-height: 1.16;
  margin-bottom: 1.6rem;
  text-wrap: balance;
}
.contact-card a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  max-width: 100%;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-decoration-color: var(--color-border-strong);
  text-underline-offset: 0.24em;
}
.contact-card a:hover {
  color: var(--color-link);
  text-decoration-color: currentColor;
}
.map-wrap {
  background: var(--color-surface-1);
  overflow: hidden;
}
.map-wrap iframe {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 27rem;
  border: 0;
}
.contact-grid--compact {
  display: block;
}
.contact-grid--compact .contact-card {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  column-gap: clamp(2rem, 5vw, 5rem);
}
.contact-grid--compact section {
  border-bottom: none;
}
.district-wrap {
  min-width: 0;
  border: 1px solid var(--color-border);
  min-height: 23rem;
}
@media (max-width: 800px) {
  h1 {
    font-size: clamp(2.5rem, 11vw, 4.5rem);
  }
  .contact-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 2rem;
  }
  .map-wrap iframe {
    min-height: 21rem;
  }
}
</style>
