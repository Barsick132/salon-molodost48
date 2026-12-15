<script setup lang="ts">
import { ref, computed, onMounted, watch } from 'vue';
import { api, ApiError } from '@/api/client';
import { mapEmbedUrl, useSiteStore, type SiteSettings } from '@/stores/site';
import { Btn, Field, Flash, IconBtn, ImageUploader, Radio, Checkbox } from '@/components/ui';
import {
  DEFAULT_DIKIDI_URL,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_WORKING_HOURS,
  DAYS_OF_WEEK,
  formatWorkingHours,
  makeDefaultWeekly,
  WorkingHours,
  ContactDto,
} from '@molodost/shared';

const site = useSiteStore();
const loading = ref(true);
const loadError = ref(false);
const accentPresets = [
  DEFAULT_ACCENT_COLOR,
  '#A73555',
  '#97432E',
  '#6D5633',
  '#25654E',
  '#2A6077',
  '#524F8D',
  '#60395B',
];
const messages = {
  design: 'Цвет сохранён',
  brand: 'Бренд сохранён',
  contact: 'Контакты сохранены',
  map: 'Настройки карты сохранены',
  cta: 'Кнопка «Записаться онлайн» обновлена',
};
type Section = keyof typeof messages;
const saving = ref<Section | null>(null);
const message = ref<Partial<Record<Section, { type: 'ok' | 'error'; text: string }>>>({});
const uploadError = ref<string | null>(null);
const accentColor = ref<string>(DEFAULT_ACCENT_COLOR);
const validColor = computed(() => /^#[0-9a-f]{6}$/i.test(accentColor.value));

const brand = ref({
  brandName: String(DEFAULT_BRAND_NAME),
  brandTagline: String(DEFAULT_BRAND_TAGLINE),
  seoTitle: '',
  seoDescription: '',
  logoUrl: '',
  faviconUrl: '',
});
const logoUploading = ref(false);
const faviconUploading = ref(false);

async function uploadImage(field: 'logo' | 'favicon', file: File) {
  if (field === 'logo') logoUploading.value = true;
  else faviconUploading.value = true;
  uploadError.value = null;
  try {
    const fd = new FormData();
    fd.append('file', file);
    const data = await api<{ url: string }>('/admin/media', { method: 'POST', body: fd });
    if (field === 'logo') brand.value.logoUrl = data.url;
    else brand.value.faviconUrl = data.url;
  } catch (e) {
    uploadError.value = e instanceof ApiError ? e.message : 'Не удалось загрузить изображение';
  } finally {
    if (field === 'logo') logoUploading.value = false;
    else faviconUploading.value = false;
  }
}

const contact = ref({
  address: '',
  phones: [''],
  servicesPhoneIndex: -1,
  email: '',
  workingHours: structuredClone(DEFAULT_WORKING_HOURS) as WorkingHours,
  socials: [] as { name: string; url: string }[],
});

const map_ = ref({
  provider: 'yandex' as 'yandex' | 'custom' | 'hidden',
  iframeUrl: '',
  zoom: 15,
});
const mapPreviewSrc = computed(() =>
  mapEmbedUrl(
    { ...map_.value, hidden: false },
    site.settings.brand.name,
    site.settings.contact.address,
  ),
);

const cta = ref({
  ctaLabel: String(DEFAULT_BOOKING_LABEL),
  ctaUrl: String(DEFAULT_DIKIDI_URL),
  ctaShowInToolbar: true,
  ctaShowInHero: true,
  ctaShowInCtaStripBlock: true,
  ctaShowInFooter: true,
});

// A success indicator only applies to the values that were submitted.
for (const [section, form] of Object.entries({
  design: accentColor,
  brand,
  contact,
  map: map_,
  cta,
})) {
  watch(
    form,
    () => {
      delete message.value[section as Section];
    },
    { deep: true },
  );
}

async function loadAll() {
  loading.value = true;
  loadError.value = false;
  try {
    await site.fetch(true);
    if (site.error) {
      loadError.value = true;
      return;
    }
    // A draft must not mutate public data before the owner clicks Save.
    const pub: SiteSettings = JSON.parse(JSON.stringify(site.settings));
    brand.value = {
      brandName: pub.brand.name,
      brandTagline: pub.brand.tagline,
      seoTitle: pub.seo.title || '',
      seoDescription: pub.seo.description || '',
      logoUrl: pub.logoUrl || '',
      faviconUrl: pub.faviconUrl || '',
    };
    accentColor.value = pub.accentColor || DEFAULT_ACCENT_COLOR;
    const { address, phones, servicesPhone, email, workingHours, socials } = pub.contact;
    contact.value = {
      address,
      phones: phones.length ? phones : [''],
      servicesPhoneIndex: phones.indexOf(servicesPhone),
      email,
      workingHours:
        typeof workingHours === 'object' ? workingHours : structuredClone(DEFAULT_WORKING_HOURS),
      socials: Object.entries(socials).map(([name, url]) => ({ name, url })),
    };
    map_.value = {
      provider: pub.map.hidden ? 'hidden' : pub.map.provider,
      iframeUrl: pub.map.iframeUrl || '',
      zoom: pub.map.zoom,
    };
    cta.value = {
      ctaLabel: pub.cta.label,
      ctaUrl: pub.cta.url,
      ctaShowInToolbar: pub.cta.showInToolbar,
      ctaShowInHero: pub.cta.showInHero,
      ctaShowInCtaStripBlock: pub.cta.showInCtaStripBlock,
      ctaShowInFooter: pub.cta.showInFooter,
    };
  } catch {
    loadError.value = true;
  } finally {
    loading.value = false;
  }
}

function showError(section: Section, text: string) {
  message.value[section] = { type: 'error', text };
}

async function save(section: Section, body: object) {
  if (saving.value) return;
  saving.value = section;
  delete message.value[section];
  const path = section === 'design' ? 'brand' : section;
  try {
    await api('/admin/site/' + path, { method: 'PUT', body });
    await site.fetch(true);
    if (site.error)
      return showError(section, 'Сохранено. Обновите страницу, чтобы загрузить изменения.');
    message.value[section] = { type: 'ok', text: messages[section] };
  } catch (e) {
    showError(
      section,
      e instanceof ApiError ? e.message : 'Не удалось сохранить. Проверьте соединение.',
    );
  } finally {
    saving.value = null;
  }
}

function saveBrand() {
  if (!brand.value.brandName.trim()) return showError('brand', 'Введите название салона');
  return save('brand', brand.value);
}

function saveContact() {
  const { address, phones, servicesPhoneIndex, email, workingHours, socials } = contact.value;
  if (!address.trim()) return showError('contact', 'Укажите адрес салона');
  if (!WorkingHours.safeParse(workingHours).success) {
    return showError(
      'contact',
      'Укажите часы каждого рабочего дня. Закрытие должно быть позже открытия.',
    );
  }
  const cleaned = phones.map((phone) => phone.trim()).filter(Boolean);
  const selected = phones[servicesPhoneIndex]?.trim();
  const links: Record<string, string> = Object.create(null);
  const seen = new Set<string>();
  for (const item of socials) {
    const name = item.name.trim();
    const url = item.url.trim();
    if (!name && !url) continue;
    if (!name || name === '__proto__' || !/^https:\/\//i.test(url)) {
      return showError('contact', 'Укажите название и ссылку с https:// для каждой соцсети.');
    }
    if (seen.has(name.toLowerCase())) return showError('contact', 'Название соцсети повторяется.');
    seen.add(name.toLowerCase());
    links[name] = url;
  }
  const body = ContactDto.safeParse({
    address: address.trim(),
    phones: cleaned,
    servicesPhone: selected || cleaned[0] || '',
    email: email.trim(),
    workingHours,
    socials: links,
  });
  if (!body.success) {
    const field = body.error.issues[0]?.path[0];
    return showError(
      'contact',
      field === 'phones'
        ? 'Проверьте номера телефонов.'
        : field === 'email'
          ? 'Проверьте адрес электронной почты.'
          : 'Проверьте ссылки на соцсети.',
    );
  }
  return save('contact', body.data);
}

function saveMap() {
  const { provider, iframeUrl, zoom } = map_.value;
  if (provider === 'custom') {
    if (!mapPreviewSrc.value) return showError('map', 'Введите HTTPS-ссылку на карту.');
    return save('map', { provider, iframeUrl: iframeUrl.trim() });
  }
  if (provider === 'hidden') return save('map', { provider });
  if (!Number.isInteger(zoom) || zoom < 1 || zoom > 21) {
    return showError('map', 'Выберите целый масштаб от 1 до 21.');
  }
  return save('map', { provider, zoom });
}

function removePhone(i: number) {
  const form = contact.value;
  form.phones.splice(i, 1);
  if (!form.phones.length) form.phones.push('');
  if (form.servicesPhoneIndex === i) form.servicesPhoneIndex = -1;
  else if (form.servicesPhoneIndex > i) form.servicesPhoneIndex--;
}

/** Switch between 'daily' and 'weekly' in the form. */
const hoursMode = computed<'daily' | 'weekly'>({
  get: () => contact.value.workingHours.mode,
  set: (v) => {
    if (v === contact.value.workingHours.mode) return;
    if (v === 'daily') {
      // Collapse the current weekly schedule into one pair: prefer the
      // first non-closed day's hours so the operator doesn't lose what
      // they just typed in row 0.
      const w = contact.value.workingHours as Extract<WorkingHours, { mode: 'weekly' }>;
      const first = w.weekly.find((d) => !d.isClosed) ?? w.weekly[0];
      const start = first?.start ?? '10:00';
      const end = first?.end ?? '20:00';
      contact.value.workingHours = { mode: 'daily', daily: { start, end } };
    } else {
      // Switch to weekly using the current daily pair as the seed.
      const d = (contact.value.workingHours as Extract<WorkingHours, { mode: 'daily' }>).daily;
      contact.value.workingHours = makeDefaultWeekly(d.start, d.end);
    }
  },
});

function setDaily(field: 'start' | 'end', value: string) {
  if (contact.value.workingHours.mode !== 'daily') return;
  contact.value.workingHours.daily[field] = value;
}

function setDayClosed(i: number, isClosed: boolean) {
  if (contact.value.workingHours.mode !== 'weekly') return;
  const day = contact.value.workingHours.weekly[i];
  if (!day) return;
  day.isClosed = isClosed;
  if (isClosed) {
    // Clear the time strings when closed so we never carry a stale
    // pair. They become irrelevant for rendering (we emit "выходной")
    // and Zod's DaySchedule doesn't require them when isClosed.
    day.start = undefined;
    day.end = undefined;
  } else {
    // Re-seed with a sensible default so the field has a value the
    // operator can tweak.
    day.start = day.start ?? '10:00';
    day.end = day.end ?? '20:00';
  }
}

function setDayTime(i: number, field: 'start' | 'end', value: string) {
  if (contact.value.workingHours.mode !== 'weekly') return;
  const day = contact.value.workingHours.weekly[i];
  if (!day || day.isClosed) return;
  day[field] = value;
}

/** Mass-edit inputs: a single time pair to apply to every open day. */
const bulkStart = ref('10:00');
const bulkEnd = ref('20:00');

function applyBulk() {
  if (contact.value.workingHours.mode !== 'weekly') return;
  for (const day of contact.value.workingHours.weekly) {
    if (day.isClosed) continue;
    day.start = bulkStart.value;
    day.end = bulkEnd.value;
  }
}

onMounted(loadAll);
</script>

<template>
  <div class="admin-settings">
    <header class="page-head">
      <h1>Настройки сайта</h1>
      <p class="page-sub">Сохраняйте изменения отдельно в каждом разделе.</p>
    </header>

    <p v-if="loading" role="status">Загружаем настройки…</p>
    <div v-else-if="loadError" role="alert">
      Не удалось загрузить настройки.
      <Btn @click="loadAll">Повторить</Btn>
    </div>
    <template v-else>
      <!-- ====== DESIGN ====== -->
      <section class="card card--accent">
        <header class="card__head">
          <div>
            <h2>Дизайн</h2>
            <p>Цвет кнопок и акцентов на сайте.</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'design'"
            :disabled="!!saving || !validColor"
            @click="save('design', { accentColor })"
          >
            {{ saving === 'design' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.design" :type="message.design.type">{{ message.design.text }}</Flash>

        <div class="accent-picker">
          <label class="accent-picker__swatch-wrap">
            <input
              :value="validColor ? accentColor : DEFAULT_ACCENT_COLOR"
              @input="accentColor = ($event.target as HTMLInputElement).value"
              type="color"
              class="accent-picker__native"
              aria-label="Выбор акцентного цвета"
            />
            <span
              class="accent-picker__swatch"
              :style="{ backgroundColor: validColor ? accentColor : undefined }"
            />
          </label>
          <div class="accent-picker__controls">
            <Field
              label="HEX"
              :error="validColor ? undefined : 'Укажите # и шесть цифр или букв A–F'"
            >
              <input
                v-model="accentColor"
                class="field__input field__input--mono"
                spellcheck="false"
                maxlength="7"
              />
            </Field>
            <div class="accent-picker__presets">
              <button
                v-for="preset in accentPresets"
                :key="preset"
                type="button"
                class="accent-picker__preset"
                :style="{ background: preset }"
                :aria-label="`Пресет ${preset}`"
                @click="accentColor = preset"
              />
            </div>
          </div>
          <div class="accent-picker__preview">
            <span class="field__hint">Где используется</span>
            <div class="accent-picker__chips">
              <span
                class="accent-chip accent-chip--bg"
                :style="{ backgroundColor: validColor ? accentColor : undefined }"
                >Кнопка</span
              >
              <span class="accent-chip accent-chip--text" :style="{ color: accentColor }"
                >Ссылка</span
              >
              <span class="accent-chip accent-chip--border" :style="{ borderColor: accentColor }"
                >Граница</span
              >
              <span
                class="accent-chip accent-chip--dot"
                :style="{ backgroundColor: validColor ? accentColor : undefined }"
              />
            </div>
          </div>
        </div>
      </section>

      <!-- ====== BRAND ====== -->
      <section class="card">
        <header class="card__head">
          <div>
            <h2>Бренд</h2>
            <p>Название, слоган, логотип, SEO</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'brand'"
            :disabled="!!saving || logoUploading || faviconUploading"
            @click="saveBrand"
          >
            {{ saving === 'brand' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.brand" :type="message.brand.type">{{ message.brand.text }}</Flash>

        <!-- Logo + Favicon uploaders -->
        <div class="grid grid--two">
          <ImageUploader
            label="Логотип"
            :model-value="brand.logoUrl"
            :uploading="logoUploading"
            empty-text="Логотип не загружен"
            @file="uploadImage('logo', $event)"
            @clear="brand.logoUrl = ''"
          />
          <ImageUploader
            label="Иконка вкладки (favicon)"
            :model-value="brand.faviconUrl"
            :uploading="faviconUploading"
            square
            empty-text="Иконка не загружена"
            @file="uploadImage('favicon', $event)"
            @clear="brand.faviconUrl = ''"
          />
        </div>
        <Flash v-if="uploadError" type="error">{{ uploadError }}</Flash>

        <div class="grid">
          <Field label="Название">
            <input v-model.trim="brand.brandName" maxlength="120" class="field__input" />
          </Field>
          <Field label="Слоган">
            <input v-model.trim="brand.brandTagline" maxlength="300" class="field__input" />
          </Field>
          <Field label="SEO title">
            <input v-model.trim="brand.seoTitle" maxlength="300" class="field__input" />
          </Field>
          <Field label="SEO description" class="field--full">
            <textarea
              v-model.trim="brand.seoDescription"
              maxlength="1000"
              class="field__input"
              rows="2"
            />
          </Field>
        </div>
      </section>

      <!-- ====== CONTACT ====== -->
      <section class="card">
        <header class="card__head">
          <div>
            <h2>Контакты</h2>
            <p>Адрес, телефоны, email, часы работы, соцсети</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'contact'"
            :disabled="!!saving"
            @click="saveContact"
          >
            {{ saving === 'contact' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.contact" :type="message.contact.type">{{
          message.contact.text
        }}</Flash>

        <div class="grid">
          <Field label="Адрес">
            <input v-model.trim="contact.address" maxlength="300" class="field__input" />
          </Field>
          <Field label="Email">
            <input v-model.trim="contact.email" maxlength="160" type="email" class="field__input" />
          </Field>

          <div class="field field--full">
            <span class="field__label">Телефоны</span>
            <div class="phones">
              <div v-for="(p, i) in contact.phones" :key="i" class="phones__row">
                <input
                  v-model="contact.phones[i]"
                  :aria-label="`Телефон ${i + 1}`"
                  maxlength="40"
                  type="tel"
                  class="field__input"
                />
                <label class="phones__booking" :title="'Показывать в блоке «Услуги»'">
                  <input
                    type="radio"
                    name="servicesPhone"
                    :checked="contact.servicesPhoneIndex === i"
                    @change="contact.servicesPhoneIndex = i"
                  />
                  <span>Для записи на услуги</span>
                </label>
                <IconBtn danger aria-label="Удалить телефон" @click="removePhone(i)">✕</IconBtn>
              </div>
              <button
                type="button"
                class="link-btn"
                v-if="contact.phones.length < 10"
                @click="contact.phones.push('')"
              >
                + телефон
              </button>
              <span class="field__hint">
                На странице услуг показывается выбранный номер. По умолчанию используется первый.
              </span>
            </div>
          </div>

          <div class="field field--full">
            <span class="field__label">Часы работы</span>

            <!-- Mode picker: daily ↔ weekly. Radio uses the shared UI
               primitive so the look matches the rest of the admin. -->
            <div class="hours-mode">
              <Radio
                v-model="hoursMode"
                name="hoursMode"
                value="daily"
                label="Ежедневно одинаково"
              />
              <Radio v-model="hoursMode" name="hoursMode" value="weekly" label="По дням недели" />
            </div>

            <!-- DAILY block -->
            <div v-if="contact.workingHours.mode === 'daily'" class="hours-block">
              <div class="hours-block__times">
                <Field label="Открытие">
                  <input
                    type="time"
                    class="field__input"
                    :value="contact.workingHours.daily.start"
                    @input="setDaily('start', ($event.target as HTMLInputElement).value)"
                  />
                </Field>
                <Field label="Закрытие">
                  <input
                    type="time"
                    class="field__input"
                    :value="contact.workingHours.daily.end"
                    @input="setDaily('end', ($event.target as HTMLInputElement).value)"
                  />
                </Field>
              </div>
            </div>

            <!-- WEEKLY block -->
            <div v-else class="hours-block">
              <div class="hours-week">
                <div
                  v-for="(day, i) in (
                    contact.workingHours as Extract<WorkingHours, { mode: 'weekly' }>
                  ).weekly"
                  :key="day.day"
                  class="hours-week__row"
                >
                  <span class="hours-week__day">{{ DAYS_OF_WEEK[i] }}</span>
                  <Checkbox
                    :model-value="day.isClosed"
                    @update:model-value="(v: boolean) => setDayClosed(i, v)"
                    label="выходной"
                  />
                  <div class="hours-week__times">
                    <Field label="Открытие">
                      <input
                        type="time"
                        class="field__input"
                        :value="day.start"
                        :disabled="day.isClosed"
                        @input="setDayTime(i, 'start', ($event.target as HTMLInputElement).value)"
                      />
                    </Field>
                    <Field label="Закрытие">
                      <input
                        type="time"
                        class="field__input"
                        :value="day.end"
                        :disabled="day.isClosed"
                        @input="setDayTime(i, 'end', ($event.target as HTMLInputElement).value)"
                      />
                    </Field>
                  </div>
                </div>
              </div>
              <!-- Mass-edit shortcut: "apply same hours to every day".
                 Fills weekly from the current daily pair if we're in
                 weekly mode; otherwise ignored. -->
              <div class="hours-bulk">
                <span class="hours-bulk__label">Применить ко всем рабочим дням</span>
                <input
                  type="time"
                  class="field__input hours-bulk__time"
                  aria-label="Открытие в рабочие дни"
                  :value="bulkStart"
                  @input="bulkStart = ($event.target as HTMLInputElement).value"
                />
                <span class="hours-bulk__sep">–</span>
                <input
                  type="time"
                  class="field__input hours-bulk__time"
                  aria-label="Закрытие в рабочие дни"
                  :value="bulkEnd"
                  @input="bulkEnd = ($event.target as HTMLInputElement).value"
                />
                <Btn
                  variant="primary"
                  size="sm"
                  :disabled="!bulkStart || !bulkEnd || bulkEnd <= bulkStart"
                  @click="applyBulk"
                  >Применить</Btn
                >
              </div>
            </div>

            <span class="field__hint">
              <strong>Предпросмотр:</strong> {{ formatWorkingHours(contact.workingHours) }}
            </span>
          </div>

          <div class="field field--full">
            <span class="field__label">Соцсети</span>
            <div class="socials-list">
              <div v-for="(social, i) in contact.socials" :key="i" class="socials-list__row">
                <Field label="Название сети">
                  <input class="field__input" v-model.trim="social.name" maxlength="40" />
                </Field>
                <Field label="Ссылка на профиль">
                  <input
                    class="field__input"
                    type="url"
                    v-model.trim="social.url"
                    placeholder="https://"
                  />
                </Field>
                <IconBtn
                  danger
                  :aria-label="`Удалить сеть ${social.name}`"
                  @click="contact.socials.splice(i, 1)"
                  >✕</IconBtn
                >
              </div>
              <button
                type="button"
                class="link-btn"
                @click="contact.socials.push({ name: '', url: '' })"
              >
                Добавить соцсеть
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ====== MAP ====== -->
      <section class="card">
        <header class="card__head">
          <div>
            <h2>Карта</h2>
            <p>
              Яндекс Карты используют сохранённый адрес. Можно указать другую карту или скрыть её.
            </p>
          </div>
          <Btn variant="primary" :loading="saving === 'map'" :disabled="!!saving" @click="saveMap">
            {{ saving === 'map' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.map" :type="message.map.type">{{ message.map.text }}</Flash>

        <div class="grid">
          <Field label="Провайдер">
            <select v-model="map_.provider" class="field__input">
              <option value="yandex">Яндекс Карты по адресу</option>
              <option value="custom">Своя карта</option>
              <option value="hidden">Скрыть карту</option>
            </select>
          </Field>
          <Field v-if="map_.provider === 'yandex'" label="Масштаб">
            <input v-model.number="map_.zoom" type="number" min="1" max="21" class="field__input" />
          </Field>

          <Field
            v-if="map_.provider === 'custom'"
            label="URL iframe (любой провайдер)"
            class="field--full"
            hint="Вставьте полный src из встраивания любого картографического сервиса."
          >
            <input
              v-model.trim="map_.iframeUrl"
              maxlength="2000"
              class="field__input"
              placeholder="https://"
            />
          </Field>

          <div v-if="mapPreviewSrc" class="map-preview field--full">
            <p class="map-preview__caption">Предпросмотр</p>
            <iframe
              :src="mapPreviewSrc"
              title="Предпросмотр карты"
              loading="lazy"
              referrerpolicy="no-referrer"
            />
          </div>
        </div>
      </section>

      <!-- ====== CTA ====== -->
      <section class="card">
        <header class="card__head">
          <div>
            <h2>Кнопка «Записаться онлайн»</h2>
            <p>Задайте ссылку и выберите, где показывать кнопку записи.</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'cta'"
            :disabled="!!saving"
            @click="save('cta', cta)"
          >
            {{ saving === 'cta' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.cta" :type="message.cta.type">{{ message.cta.text }}</Flash>

        <div class="grid">
          <Field label="Текст кнопки">
            <input
              v-model.trim="cta.ctaLabel"
              maxlength="60"
              class="field__input"
              :placeholder="DEFAULT_BOOKING_LABEL"
            />
          </Field>
          <Field
            label="Ссылка (URL)"
            class="field--full"
            hint="Для онлайн-записи укажите HTTPS-ссылку. Для звонка используйте tel:+7…"
          >
            <input
              v-model.trim="cta.ctaUrl"
              maxlength="500"
              class="field__input"
              placeholder="https://"
            />
          </Field>

          <div class="cta-toggles">
            <strong class="cta-toggles__heading">Где показывать кнопку</strong>
            <label class="check">
              <input type="checkbox" v-model="cta.ctaShowInToolbar" />
              <span>В шапке сайта</span>
            </label>
            <label class="check">
              <input type="checkbox" v-model="cta.ctaShowInHero" />
              <span>На обложке</span>
            </label>
            <label class="check">
              <input type="checkbox" v-model="cta.ctaShowInCtaStripBlock" />
              <span>В блоке записи</span>
            </label>
            <label class="check">
              <input type="checkbox" v-model="cta.ctaShowInFooter" />
              <span>Внизу страницы</span>
            </label>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
/*
 * Reusable primitives (.field, .btn, .icon-btn, .image-uploader,
 * .flash, .link-btn, .page-head, .card, .spinner) live in
 * apps/web/src/styles/admin.css and are loaded once globally.
 *
 * This <style> block keeps only what's page-specific to
 * SettingsPage: accent picker, grids, phones/socials rows,
 * map preview, visibility toggles, and hours table.
 */

.admin-settings {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
  max-width: 100%;
  min-width: 0;
}

/* Field wrapper modifiers: spans the full grid row. */
.field--full {
  grid-column: 1 / -1;
}

/* CTA toggles row (replaces an inline style block). */
.cta-toggles {
  grid-column: 1 / -1;
  display: flex;
  gap: 0.5rem 1.5rem;
  flex-wrap: wrap;
  align-items: center;
  padding: 0.5rem 0;
}
.cta-toggles__heading {
  font-size: 0.875rem;
  color: var(--color-text-secondary);
  width: 100%;
}

/* ===== Accent colour picker (Дизайн card) =====
   The native <input type="color"> is visually tiny and ugly on every
   browser, so we hide it and overlay a big swatch button that proxies
   clicks to it. The HEX input + preset chips give precise control
   without making people hand-type a 6-digit hex. */
.card--accent {
  border-top: 2px solid var(--color-accent);
}

.accent-picker {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}
.accent-picker__swatch-wrap {
  position: relative;
  width: 96px;
  height: 96px;
  border-radius: var(--radius-md, 8px);
  overflow: hidden;
  cursor: pointer;
  box-shadow: var(--shadow-sm);
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}
.accent-picker__swatch-wrap:hover {
  transform: translateY(-1px);
  box-shadow: var(--shadow-md);
}
.accent-picker__swatch {
  display: block;
  width: 100%;
  height: 100%;
  border: 1px solid rgba(255, 255, 255, 0.12);
}
/* Native picker is invisible but receives clicks via the wrap. */
.accent-picker__native {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  opacity: 0;
  cursor: pointer;
  border: 0;
  padding: 0;
}

.accent-picker__controls {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.accent-picker__presets {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(44px, 1fr));
  gap: 0.4rem;
}
.accent-picker__preset {
  width: 100%;
  min-height: 44px;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.1);
  cursor: pointer;
  transition:
    transform 0.12s ease,
    border-color 0.12s ease;
  padding: 0;
}
.accent-picker__preset:hover {
  transform: scale(1.08);
  border-color: rgba(255, 255, 255, 0.4);
}

.accent-picker__preview {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}
.accent-picker__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  align-items: center;
}
.accent-chip {
  display: inline-flex;
  align-items: center;
  padding: 0.4rem 0.7rem;
  font-size: 0.78rem;
  border-radius: 6px;
  font-weight: 600;
}
.accent-chip--bg {
  color: #fff;
}
.accent-chip--text {
  background: var(--color-surface-2, #1f1f1f);
  border: 1px solid var(--color-border, #2a2a2a);
}
.accent-chip--border {
  background: transparent;
  color: var(--color-text-primary, #fff);
  border: 2px solid;
}
.accent-chip--dot {
  width: 14px;
  height: 14px;
  padding: 0;
  border-radius: 50%;
}

@media (max-width: 800px) {
  .accent-picker {
    grid-template-columns: 1fr;
  }
  .accent-picker__swatch-wrap {
    width: 72px;
    height: 72px;
  }
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 240px), 1fr));
  gap: 1rem;
  /* Horizontal + vertical padding all inherited from
     .card > :not(.card__head) so this grid sits at the same rhythm
     as every other admin section. */
}
.grid--two {
  grid-template-columns: 1fr 1fr;
}

.image-uploader__preview--sq {
  width: 80px;
}

.phones,
.socials-list {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}
.phones__row,
.socials-list__row {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  flex-wrap: wrap;
}
.field,
.field__input {
  min-width: 0;
}
.socials-list__row {
  align-items: flex-end;
}
.phones__row .field__input,
.socials-list__row .field {
  flex: 1 1 180px;
  min-width: 0;
}
/* Inline label/radio that marks a phone as the booking phone for the
   public Services module. Sits between the input and the delete icon,
   wraps below on narrow viewports so it never pushes the X off-screen. */
.phones__booking {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.875rem;
  color: var(--color-text-secondary);
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  min-height: 44px;
  user-select: none;
}
.phones__booking:hover {
  color: var(--color-text-primary);
  border-color: var(--color-border-strong);
}
.phones__booking input[type='radio'] {
  margin: 0;
  accent-color: var(--color-accent);
  cursor: pointer;
}

/* ── Working hours form ──
   Two-line: mode picker (Radio) + either a single time pair (daily)
   or 7 per-day rows with isClosed checkbox (weekly). */
.hours-mode {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem 1.2rem;
  margin-bottom: 0.6rem;
}
.hours-block {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}
.hours-block__times {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
@media (max-width: 480px) {
  .hours-block__times {
    grid-template-columns: 1fr;
  }
}
.hours-week {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.hours-week__row {
  display: grid;
  grid-template-columns: 36px auto 1fr;
  align-items: center;
  gap: 0.6rem;
  padding: 0.4rem 0.5rem;
  border-radius: var(--radius-sm, 6px);
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
}
.hours-week__row:focus-within {
  border-color: var(--color-accent);
}
.hours-week__day {
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--color-text-primary);
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}
.hours-week__times {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.5rem;
}
.hours-week__times .field__input:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
@media (max-width: 600px) {
  .hours-week__row {
    grid-template-columns: 1fr;
    gap: 0.4rem;
  }
  .hours-week__day {
    text-align: left;
  }
  .hours-week__times {
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
  }
}
.hours-bulk {
  display: flex;
  align-items: end;
  gap: 0.5rem;
  padding: 0.6rem 0.75rem;
  background: var(--color-surface-2);
  border: 1px dashed var(--color-border);
  border-radius: var(--radius-md);
  flex-wrap: wrap;
}
.hours-bulk__label {
  font-size: 0.78rem;
  color: var(--color-text-muted);
  flex: 1 1 100%;
}
.hours-bulk__time {
  max-width: 140px;
  padding: 0.4rem 0.5rem;
  font-size: 0.85rem;
}
.hours-bulk__sep {
  color: var(--color-text-muted);
  padding-bottom: 0.4rem;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.875rem;
  padding-top: 0.4rem;
}
.cta-toggles .check {
  cursor: pointer;
  min-height: 44px;
}
.check input {
  width: 18px;
  height: 18px;
  accent-color: var(--color-accent);
}

.map-preview {
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--color-border);
}
.map-preview__caption {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-text-muted);
  margin: 0;
  padding: 0.5rem 0.85rem;
  background: var(--color-surface-2);
  border-bottom: 1px solid var(--color-border);
  font-weight: 600;
}
.map-preview iframe {
  display: block;
  width: 100%;
  height: 360px;
  border: none;
}

@media (max-width: 700px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
  .grid--two {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
