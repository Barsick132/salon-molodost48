<script setup lang="ts">
import { computed } from 'vue';
import { Globe, Mail, MapPin, Phone } from '@lucide/vue';
import type { VacancyDetails } from '@molodost/shared';
import { useSiteStore } from '@/stores/site';
import { applicationLink, vacancyLines } from '@/utils/vacancies';
import VacancyFacts from './VacancyFacts.vue';
import { useMeasure } from '@/composables/useMeasurement';

const measure = useMeasure();
const props = defineProps<{ item: VacancyDetails; preview?: boolean }>();
const site = useSiteStore();
const contact = computed(() => applicationLink(props.item, site.settings.contact));
const photo = computed(() =>
  props.preview ? props.item.imageUrl.replace('/api/', '/api/admin/') : props.item.imageUrl,
);
const sections = computed(() =>
  [
    { title: 'Обязанности', lines: vacancyLines(props.item.responsibilities) },
    { title: 'Требования', lines: vacancyLines(props.item.requirements) },
    { title: 'Условия', lines: vacancyLines(props.item.conditions) },
  ].filter((section) => section.lines.length),
);
</script>

<template>
  <article class="vacancy">
    <div class="spread" :class="{ illustrated: photo }">
      <img
        v-if="photo"
        class="portrait"
        :src="photo"
        :alt="item.alt"
        :style="{ objectPosition: item.photoFocus }"
      />
      <div class="story">
        <header>
          <component :is="preview ? 'h3' : 'h1'" class="position">{{ item.title }}</component>
          <VacancyFacts :item="item" />
          <p v-if="site.settings.contact.address" class="address">
            <MapPin :size="18" aria-hidden="true" />
            {{ site.settings.contact.address }}
          </p>
          <div class="respond">
            <template v-if="contact">
              <a
                class="site-action"
                :href="preview ? undefined : contact.href"
                :target="contact.type === 'web' ? '_blank' : undefined"
                rel="noopener noreferrer"
                :aria-disabled="preview || undefined"
                @click.capture="!preview && measure('apply', 'content')"
              >
                <component
                  :is="contact.type === 'phone' ? Phone : contact.type === 'email' ? Mail : Globe"
                  :size="19"
                  aria-hidden="true"
                />
                Откликнуться
              </a>
              <span>{{ contact.label }}</span>
            </template>
            <span v-else-if="preview" class="site-action" aria-disabled="true"
              >Контакты салона</span
            >
            <RouterLink
              v-else
              class="site-action"
              to="/contacts"
              @click.capture="measure('navigate', 'content', 'contacts')"
              >Контакты салона</RouterLink
            >
          </div>
        </header>
        <p v-if="item.description" class="description">{{ item.description }}</p>
        <section v-for="section in sections" :key="section.title">
          <component :is="preview ? 'h4' : 'h2'">{{ section.title }}</component>
          <ul>
            <li v-for="(line, index) in section.lines" :key="index">{{ line }}</li>
          </ul>
        </section>
      </div>
    </div>
  </article>
</template>

<style scoped>
.vacancy {
  container-type: inline-size;
  min-width: 0;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
  background: var(--color-bg);
}
.spread {
  display: grid;
  gap: clamp(1.5rem, 5cqi, 5.5rem);
  align-items: start;
}
.portrait {
  width: 100%;
  aspect-ratio: 5 / 4;
  max-height: 44svh;
  object-fit: cover;
}
.story {
  width: 100%;
  max-width: 48rem;
  margin-inline: auto;
  min-width: 0;
}
.story header {
  display: grid;
  gap: 1rem;
}
.position {
  font: 500 clamp(2.15rem, 6.1cqi, 5.25rem)/1.12 var(--display);
  text-transform: uppercase;
  letter-spacing: -0.04em;
  text-wrap: balance;
  margin-bottom: 0.4rem;
}
.address,
.respond {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  color: var(--color-text-secondary);
}
.respond {
  flex-wrap: wrap;
  gap: 0.9rem 1.3rem;
  margin-top: 0.7rem;
  font-size: 0.94rem;
}
.respond [aria-disabled] {
  pointer-events: none;
}
.description,
section {
  margin-top: clamp(1.5rem, 3cqi, 2.5rem);
  padding-top: clamp(1.25rem, 2.5cqi, 2rem);
  border-top: 1px solid var(--color-border);
}
.description {
  font-size: clamp(1.05rem, 1.6cqi, 1.28rem);
  line-height: 1.6;
  white-space: pre-line;
}
section :is(h2, h4) {
  font-size: clamp(1.35rem, 2.4cqi, 1.75rem);
  margin-bottom: 1rem;
  letter-spacing: -0.035em;
}
ul {
  padding-left: 1.1rem;
  line-height: 1.6;
  color: var(--color-text-secondary);
}
li {
  padding-left: 0.4rem;
}
li + li {
  margin-top: 0.6rem;
}
li::marker {
  color: var(--color-link);
}
@container (min-width: 48rem) {
  .illustrated {
    grid-template-columns: 42% minmax(0, 1fr);
  }
  .portrait {
    position: sticky;
    top: calc(var(--header-height) + 2rem);
    aspect-ratio: 4 / 5;
    max-height: calc(100svh - var(--header-height) - 4rem);
  }
}
</style>
