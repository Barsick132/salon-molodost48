<script setup lang="ts">
import { computed, ref } from 'vue';
import { mapEmbedUrl, useSiteStore } from '@/stores/site';
import { phoneToTel } from '@/utils/phone';

const site = useSiteStore();
const contact = computed(() => site.settings.contact);
const phones = computed(() => contact.value.phones.filter(phoneToTel));
const networks = computed(() => Object.entries(contact.value.socials).filter(([, url]) => url));
const mapIframeSrc = computed(() =>
  mapEmbedUrl(site.settings.map, site.settings.brand.name, contact.value.address),
);
const dialog = ref<HTMLDialogElement>();
const routeLink = ref<HTMLAnchorElement>();
const start = ref('');
const routeUrl = computed(() => {
  const destination = contact.value.address;
  const url = new URL('https://yandex.ru/maps/');
  url.searchParams.set('mode', 'routes');
  url.searchParams.set('rtt', 'auto');
  url.searchParams.set('rtext', start.value.trim().replaceAll('~', ' ') + '~' + destination);
  return url.href;
});
</script>

<template>
  <div class="contact-page container">
    <h1>Контакты</h1>
    <div class="contact-grid" :class="{ 'contact-grid--compact': !mapIframeSrc }">
      <div class="contact-card">
        <section v-if="contact.address" class="location">
          <h2>Адрес</h2>
          <p class="address">{{ contact.address }}</p>
          <button class="site-action route-btn" @click="dialog?.showModal()">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.7"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" />
              <circle cx="12" cy="10" r="2.75" />
            </svg>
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
              <a :href="phoneToTel(phone)">{{ phone }}</a>
            </li>
          </ul>
        </section>
        <section v-if="contact.email">
          <h2>Электронная почта</h2>
          <a :href="'mailto:' + contact.email" class="email">{{ contact.email }}</a>
        </section>
        <section v-if="networks.length">
          <h2>Мы в соцсетях</h2>
          <ul class="socials">
            <li v-for="[key, url] in networks" :key="key">
              <a :href="url" target="_blank" rel="noopener noreferrer">{{ key }}</a>
            </li>
          </ul>
        </section>
      </div>
      <div v-if="mapIframeSrc" class="map-wrap">
        <iframe
          :src="mapIframeSrc"
          referrerpolicy="no-referrer"
          title="Карта проезда"
          allowfullscreen
        />
      </div>
    </div>
    <dialog ref="dialog" aria-labelledby="route-title" @close="start = ''">
      <form method="dialog" @submit.prevent="dialog?.close()">
        <h2 id="route-title">Построить маршрут</h2>
        <label>
          Откуда вы поедете?
          <input
            v-model="start"
            type="text"
            placeholder="Адрес или остановка"
            autofocus
            @keydown.enter.prevent="routeLink?.click()"
          />
        </label>
        <p>Куда — {{ contact.address }}</p>
        <div class="route-actions">
          <a
            ref="routeLink"
            class="site-action route-btn"
            :href="routeUrl"
            target="_blank"
            rel="noopener noreferrer"
            @click="dialog?.close()"
            >Открыть в Яндекс Картах</a
          >
          <button type="submit">Отмена</button>
        </div>
      </form>
    </dialog>
  </div>
</template>

<style scoped>
.contact-page {
  padding-block: clamp(2rem, 4vw, 4.5rem) clamp(3rem, 6vw, 6rem);
  color: var(--color-text-primary);
}
h1,
#route-title {
  font: 500 clamp(3.25rem, 6.5vw, 6.5rem)/1.04 var(--display);
  letter-spacing: -0.035em;
}
h1 {
  margin: 0 0 clamp(1.75rem, 3.6vw, 3rem);
}
.contact-grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: 5vw;
}
.contact-card {
  display: grid;
  align-content: start;
  gap: 1.5rem;
  overflow-wrap: anywhere;
}
.contact-grid--compact {
  display: block;
}
.contact-grid--compact .contact-card {
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr));
  background: var(--color-surface-2);
  border-radius: 1.5rem;
  padding: clamp(1.5rem, 4vw, 3rem);
}
.contact-card h2 {
  font: inherit;
  font-size: 0.9375rem;
  color: var(--color-text-secondary);
  margin: 0 0 0.35rem;
}
.contact-card p,
.contact-card ul,
.contact-card a {
  margin: 0;
  font-size: clamp(1rem, 1.4vw, 1.17rem);
  line-height: 1.5;
}
.contact-card ul {
  list-style: none;
  padding: 0;
}
.contact-card .address {
  font: 500 clamp(1.8rem, 2.7vw, 2.65rem)/1.15 var(--display);
  margin-bottom: 1.25rem;
}
.phones,
.socials {
  display: flex;
  gap: 0 1rem;
  flex-wrap: wrap;
}
.contact-card a {
  display: inline-flex;
  align-items: center;
  min-height: 44px;
  color: inherit;
  text-decoration: underline;
  text-decoration-color: var(--color-border-strong);
  text-underline-offset: 0.24em;
}
.contact-card a:hover {
  color: var(--color-link);
  text-decoration-color: currentColor;
}
.map-wrap {
  border-radius: 1.5rem;
  background-color: var(--color-surface-2);
  overflow: hidden;
}
.map-wrap iframe {
  display: block;
  width: 100%;
  height: 100%;
  min-height: 26rem;
  border: 0;
}
dialog {
  width: min(32rem, calc(100% - 2rem));
  margin: auto;
  padding: clamp(1.25rem, 4vw, 2rem);
  border: 1px solid var(--color-border);
  border-radius: 1.5rem;
  color: inherit;
  background: var(--color-surface-1);
}
dialog::backdrop {
  background: rgb(0 0 0 / 45%);
}
#route-title {
  font-size: 2rem;
}
form,
label {
  display: grid;
  gap: 1rem;
  overflow-wrap: anywhere;
}
label {
  gap: 0.4rem;
}
input {
  width: 100%;
  border: 1px solid var(--color-border-strong);
  border-radius: 0.6rem;
  padding: 0.85rem;
  font: inherit;
  background: var(--color-bg);
  color: inherit;
}
input::placeholder {
  color: var(--color-text-muted);
  opacity: 1;
}
.route-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1rem;
}
.route-actions button {
  border: 0;
  background: transparent;
  color: inherit;
  min-height: 44px;
  cursor: pointer;
}
.route-actions button:hover {
  color: var(--color-link);
}
@media (max-width: 800px) {
  .contact-grid {
    grid-template-columns: minmax(0, 1fr);
    gap: 1.8rem;
  }
  .contact-card {
    gap: 1rem;
  }
  .map-wrap iframe {
    min-height: 20rem;
  }
}
</style>
