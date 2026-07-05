<script setup lang="ts">
/**
 * Admin SettingsPage — manages SiteSettings.
 *
 * Sections:
 *   • Brand       — name, tagline, SEO, accent color, **logo upload**, **favicon upload**
 *   • Contact     — short/long address, phones, email, hours, socials
 *   • Map         — provider (Yandex by default), coords, custom iframe, custom marker URL, zoom
 *   • Visibility  — page and section toggles (services, masters, contacts …)
 *
 * Each section saves independently via PUT /admin/site/{section}.
 */
import { ref, computed, onMounted } from 'vue';
import { api, ApiError } from '@/api/client';
import { useSiteStore } from '@/stores/site';
import { useDialog } from '@/composables/useDialog';
import { Btn, Field, Flash, IconBtn, ImageUploader, Radio, Checkbox } from '@/components/ui';
import {
  DEFAULT_DIKIDI_URL,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_ACCENT_COLOR,
  DEFAULT_ADDRESS,
  DEFAULT_WORKING_HOURS,
  DAYS_OF_WEEK,
  formatWorkingHours,
  makeDefaultWeekly,
  type WorkingHours,
  type DaySchedule,
} from '@molodost/shared';

// Mirror shared site state into this form so callers (e.g. a save
// handler) can keep the Pinia store in sync with what was just PUT.
// The store's own watcher applies any new accent color to <html>.
const site = useSiteStore();
const dialog = useDialog();

// Accent colour presets for the picker UI. Each one is balanced for
// the dark theme (saturation + lightness picked together) so nothing
// looks washed out or harsh on the surface. The default #E11D48
// (rose-600) is the current brand colour and is always present.
const ACCENT_PRESETS = [
  '#E11D48', // rose-600, current default
  '#DC2626', // red-600, pure fire
  '#F59E0B', // amber-500, warm gold
  '#10B981', // emerald-500, fresh green
  '#0EA5E9', // sky-500, cool blue
  '#8B5CF6', // violet-500, mystical purple
  '#EC4899', // pink-500, flirty pink
  '#F97316', // orange-500, citrus pop
] as const;

type Section = 'contact' | 'map' | 'brand' | 'cta';
const saving = ref<Record<Section, boolean>>({
  contact: false,
  map: false,
  brand: false,
  cta: false,
});
const message = ref<Record<Section, { type: 'ok' | 'error'; text: string } | null>>({
  contact: null,
  map: null,
  brand: null,
  cta: null,
});
const uploadError = ref<string | null>(null);

// Brand
const brand = ref({
  brandName: DEFAULT_BRAND_NAME,
  brandTagline: DEFAULT_BRAND_TAGLINE,
  seoTitle: '',
  seoDescription: '',
  accentColor: DEFAULT_ACCENT_COLOR,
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
    const res = await fetch('/api/admin/media', {
      method: 'POST',
      body: fd,
      credentials: 'include',
    });
    if (!res.ok) {
      const t = await res.text();
      throw new Error(t || `${res.status}`);
    }
    const data = (await res.json()) as { url: string };
    if (field === 'logo') brand.value.logoUrl = data.url;
    else brand.value.faviconUrl = data.url;
  } catch (e) {
    uploadError.value = e instanceof Error ? e.message : 'upload failed';
  } finally {
    if (field === 'logo') logoUploading.value = false;
    else faviconUploading.value = false;
  }
}

function pickFile(field: 'logo' | 'favicon') {
  const input = document.createElement('input');
  input.type = 'file';
  input.accept = 'image/png,image/jpeg,image/webp,image/svg+xml';
  input.onchange = () => {
    const f = input.files?.[0];
    if (f) uploadImage(field, f);
  };
  input.click();
}

async function clearImage(field: 'logo' | 'favicon') {
  if (field === 'logo') brand.value.logoUrl = '';
  else brand.value.faviconUrl = '';
}

// Contact — single `address` field. The DB schema (ContactDto in
// @molodost/shared) and the public projection both expose a single
// string; no need for a separate short/long pair any more. The
// `servicesPhone` is the phone shown in the bottom CTA of the public
// Services page; the value must match an entry in `phones` exactly.
const contact = ref({
  address: '',
  phones: [''],
  // Index of the phone that's selected as the booking phone. -1 means
  // none / fall back to the first phone. Stored as an index for cheap
  // UI updates; we resolve it to the actual phone string at save time.
  servicesPhoneIndex: -1,
  email: '',
  // Structured working hours. The admin form picks either `daily`
  // (one time for every day) or `weekly` (7 per-day entries with
  // optional isClosed flag). See @molodost/shared → working-hours.
  workingHours: structuredClone(DEFAULT_WORKING_HOURS) as WorkingHours,
  socials: { vk: '', telegram: '', whatsapp: '', instagram: '' } as Record<string, string>,
});

// Map: only three things matter — provider (yandex / custom / hidden),
// iframeUrl (only when provider = "custom"), zoom. No more
// coords / custom marker / route start hint.
const map_ = ref({
  provider: 'yandex' as 'yandex' | 'custom' | 'hidden',
  iframeUrl: '',
  zoom: 15,
});

// Visibility for the Services module (page / nav / home section) lives
// in the admin Services page now — see pages/admin/ServicesPage.vue.
// (It was here in an earlier revision; moving it next to the data it
// controls makes more sense for the editor.)

// CTA — single source of truth for the "Записаться онлайн" button.
// Visibility toggles one per surface that renders the button:
// toolbar (site header), hero (home banner), cta-strip block
// ("Готовы записаться" on the home page), footer (site footer).
const cta = ref({
  ctaLabel: DEFAULT_BOOKING_LABEL,
  ctaUrl: DEFAULT_DIKIDI_URL,
  ctaShowInToolbar: true,
  ctaShowInHero: true,
  ctaShowInCtaStripBlock: true,
  ctaShowInFooter: true,
});

const accentPresets = ACCENT_PRESETS;

// Map preview iframe src. Yandex has a free map-widget generator that
// takes a query string. When provider = "yandex" we point the iframe
// at the brand name + address (comma-separated) so Yandex can match
// the POI directly when the brand is a known place on Yandex Maps.
// Falls back to address only when the brand name is empty.
// provider = "custom" → use the user-supplied iframe URL. Hidden →
// no iframe.
const mapPreviewSrc = computed(() => {
  const m = map_.value;
  if (m.provider === 'hidden') return '';
  if (m.provider === 'custom') return m.iframeUrl || '';
  const address = contact.value.address?.trim() ?? '';
  const brandName = brand.value.brandName?.trim() ?? '';
  const query = [brandName, address].filter(Boolean).join(', ');
  const q = encodeURIComponent(query);
  const z = m.zoom ?? 15;
  return `https://yandex.ru/map-widget/v1/?text=${q}&z=${z}`;
});

async function loadAll() {
  const pub = await api<any>('/settings');
  brand.value.brandName = pub.brand.name;
  brand.value.brandTagline = pub.brand.tagline;
  brand.value.seoTitle = pub.seo.title || '';
  brand.value.seoDescription = pub.seo.description || '';
  brand.value.accentColor = pub.accentColor || DEFAULT_ACCENT_COLOR;
  brand.value.logoUrl = pub.logoUrl || '';
  brand.value.faviconUrl = pub.faviconUrl || '';

  // API exposes a single `address` field (see settings.public.ts → safe()).
  // The form uses a single input — both the map iframe and the contacts
  // card share the same string.
  contact.value.address = pub.contact.address || '';
  const loadedPhones = pub.contact.phones?.length ? pub.contact.phones : [''];
  contact.value.phones = loadedPhones;
  // Resolve servicesPhoneIndex: the API returns the chosen phone string,
  // not its index — match it back to the loaded phones array.
  const servicesPhoneStr = pub.contact.servicesPhone || '';
  contact.value.servicesPhoneIndex = servicesPhoneStr ? loadedPhones.indexOf(servicesPhoneStr) : -1;
  contact.value.email = pub.contact.email || '';
  // The API may have omitted workingHours during the first paint
  // before the admin saved it once; fall back to the historical
  // "daily 10:00-20:00" default in that case.
  contact.value.workingHours =
    (pub.contact.workingHours as WorkingHours | undefined) ??
    structuredClone(DEFAULT_WORKING_HOURS);
  if (pub.contact.socials && Object.keys(pub.contact.socials).length) {
    contact.value.socials = {
      vk: '',
      telegram: '',
      whatsapp: '',
      instagram: '',
      ...pub.contact.socials,
    };
  }

  map_.value.provider = pub.map.provider || 'yandex';
  map_.value.iframeUrl = pub.map.iframeUrl || '';
  map_.value.zoom = pub.map.zoom || 15;

  if (pub.cta) {
    cta.value.ctaLabel = pub.cta.label || DEFAULT_BOOKING_LABEL;
    cta.value.ctaUrl = pub.cta.url || DEFAULT_DIKIDI_URL;
    cta.value.ctaShowInToolbar = pub.cta.showInToolbar !== false;
    cta.value.ctaShowInHero = pub.cta.showInHero !== false;
    cta.value.ctaShowInCtaStripBlock = pub.cta.showInCtaStripBlock !== false;
    cta.value.ctaShowInFooter = pub.cta.showInFooter !== false;
  }
}

function setMsg(s: Section, type: 'ok' | 'error', text: string) {
  message.value[s] = { type, text };
  setTimeout(() => {
    if (message.value[s]?.text === text) message.value[s] = null;
  }, 5000);
}

async function saveBrand() {
  saving.value.brand = true;
  try {
    await api('/admin/site/brand', { method: 'PUT', body: brand.value });
    // Mirror the saved accent back into the shared store so the watcher
    // in useSiteStore applies it to <html> right now (live preview in
    // the admin chrome and on the public site without a full refetch).
    site.settings.accentColor = brand.value.accentColor;
    site.settings.brand = { name: brand.value.brandName, tagline: brand.value.brandTagline };
    site.settings.seo = { title: brand.value.seoTitle, description: brand.value.seoDescription };
    setMsg('brand', 'ok', 'Бренд сохранён');
  } catch (e) {
    setMsg('brand', 'error', e instanceof ApiError ? e.message : 'Не удалось');
  } finally {
    saving.value.brand = false;
  }
}

async function saveContact() {
  saving.value.contact = true;
  try {
    const cleanedPhones = contact.value.phones.map((p) => p.trim()).filter(Boolean);
    // Resolve the selected servicesPhone string. If the saved index is
    // out of bounds (e.g. admin just deleted that row) we fall back to
    // the first cleaned phone; if no phones remain we send empty.
    const idx = contact.value.servicesPhoneIndex;
    const servicesPhone =
      idx >= 0 && idx < cleanedPhones.length ? cleanedPhones[idx]! : (cleanedPhones[0] ?? '');
    const body: Record<string, unknown> = {
      address: contact.value.address?.trim() || '',
      phones: cleanedPhones,
      servicesPhone,
      email: contact.value.email,
      workingHours: contact.value.workingHours,
      socials: Object.fromEntries(
        Object.entries(contact.value.socials).filter(([, v]) => v.trim()),
      ),
    };
    await api('/admin/site/contact', { method: 'PUT', body });
    setMsg('contact', 'ok', 'Контакты сохранены');
  } catch (e) {
    setMsg('contact', 'error', e instanceof ApiError ? e.message : 'Не удалось');
  } finally {
    saving.value.contact = false;
  }
}

async function saveMap() {
  saving.value.map = true;
  try {
    const body: Record<string, unknown> = {
      provider: map_.value.provider,
      iframeUrl: map_.value.iframeUrl,
      zoom: map_.value.zoom,
    };
    await api('/admin/site/map', { method: 'PUT', body });
    setMsg('map', 'ok', 'Настройки карты сохранены');
  } catch (e) {
    setMsg('map', 'error', e instanceof ApiError ? e.message : 'Не удалось');
  } finally {
    saving.value.map = false;
  }
}

async function saveCta() {
  saving.value.cta = true;
  try {
    await api('/admin/site/cta', { method: 'PUT', body: cta.value });
    setMsg('cta', 'ok', 'Кнопка «Записаться онлайн» обновлена');
  } catch (e) {
    setMsg('cta', 'error', e instanceof ApiError ? e.message : 'Не удалось');
  } finally {
    saving.value.cta = false;
  }
}

function addPhone() {
  contact.value.phones.push('');
}
function removePhone(i: number) {
  contact.value.phones.splice(i, 1);
  if (!contact.value.phones.length) contact.value.phones.push('');
  // If the deleted phone was the booking phone, drop the selection so
  // saveContact falls back to the first phone instead of sending a
  // stale string that's no longer in the list.
  if (contact.value.servicesPhoneIndex === i) {
    contact.value.servicesPhoneIndex = -1;
  } else if (contact.value.servicesPhoneIndex > i) {
    contact.value.servicesPhoneIndex -= 1;
  }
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

function addSocial() {
  // Inline dialog with a free-text input. We use confirm() with a
  // placeholder in the message and read the answer back from the
  // user via a sibling modal — but to keep the UX simple, fall back
  // to a prompt dialog implemented via window.prompt here. The
  // rest of the admin uses the styled dialog for non-input flows.
  const key = window.prompt('Название сети (vk, telegram, whatsapp, instagram, …):')?.toLowerCase();
  if (!key) return;
  if (contact.value.socials[key]) {
    void dialog.alert({ title: 'Уже добавлено', message: `Сеть «${key}» уже есть в списке.` });
    return;
  }
  contact.value.socials[key] = '';
}
function removeSocial(key: string) {
  delete contact.value.socials[key];
}

onMounted(loadAll);
</script>

<template>
  <div class="admin-settings">
    <header class="page-head">
      <h1>Настройки сайта</h1>
      <p class="page-sub">
        Бренд, контакты, карта. Видимость раздела «Услуги» — в админке модуля «Услуги и цены».
      </p>
    </header>

    <!-- ====== DESIGN ====== -->
    <section class="card card--accent">
      <header class="card__head">
        <div>
          <h2>Дизайн</h2>
          <p>Акцентный цвет — определяет кнопки, ссылки, hover-состояния и hero accent.</p>
        </div>
        <Btn variant="primary" :loading="saving.brand" @click="saveBrand">
          {{ saving.brand ? 'Сохраняем…' : 'Сохранить' }}
        </Btn>
      </header>
      <Flash v-if="message.brand" :type="message.brand.type">{{ message.brand.text }}</Flash>

      <div class="accent-picker">
        <label class="accent-picker__swatch-wrap">
          <input
            v-model="brand.accentColor"
            type="color"
            class="accent-picker__native"
            aria-label="Выбор акцентного цвета"
          />
          <span class="accent-picker__swatch" :style="{ background: brand.accentColor }" />
        </label>
        <div class="accent-picker__controls">
          <Field label="HEX">
            <input
              v-model="brand.accentColor"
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
              @click="brand.accentColor = preset"
            />
          </div>
        </div>
        <div class="accent-picker__preview">
          <span class="field__hint">Где используется</span>
          <div class="accent-picker__chips">
            <span class="accent-chip accent-chip--bg" :style="{ background: brand.accentColor }"
              >Кнопка</span
            >
            <span class="accent-chip accent-chip--text" :style="{ color: brand.accentColor }"
              >Ссылка / hover</span
            >
            <span
              class="accent-chip accent-chip--border"
              :style="{ borderColor: brand.accentColor }"
              >Граница</span
            >
            <span class="accent-chip accent-chip--dot" :style="{ background: brand.accentColor }" />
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
        <Btn variant="primary" :loading="saving.brand" @click="saveBrand">
          {{ saving.brand ? 'Сохраняем…' : 'Сохранить' }}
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
          @pick="pickFile('logo')"
          @clear="clearImage('logo')"
        />
        <ImageUploader
          label="Иконка вкладки (favicon)"
          :model-value="brand.faviconUrl"
          :uploading="faviconUploading"
          square
          empty-text="—"
          @pick="pickFile('favicon')"
          @clear="clearImage('favicon')"
        />
      </div>
      <Flash v-if="uploadError" type="error">{{ uploadError }}</Flash>

      <div class="grid">
        <Field label="Название">
          <input v-model="brand.brandName" class="field__input" />
        </Field>
        <Field label="Слоган">
          <input v-model="brand.brandTagline" class="field__input" />
        </Field>
        <Field label="SEO title">
          <input v-model="brand.seoTitle" class="field__input" />
        </Field>
        <Field label="SEO description" class="field--full">
          <textarea v-model="brand.seoDescription" class="field__input" rows="2" />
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
        <Btn variant="primary" :loading="saving.contact" @click="saveContact">
          {{ saving.contact ? 'Сохраняем…' : 'Сохранить' }}
        </Btn>
      </header>
      <Flash v-if="message.contact" :type="message.contact.type">{{ message.contact.text }}</Flash>

      <div class="grid">
        <Field label="Адрес">
          <input
            v-model="contact.address"
            class="field__input"
            :placeholder="DEFAULT_ADDRESS"
            hint="Этот же адрес подставляется в Яндекс.Карты вместе с названием салона."
          />
        </Field>
        <Field label="Email">
          <input v-model="contact.email" type="email" class="field__input" />
        </Field>

        <div class="field">
          <span class="field__label">Телефоны</span>
          <div class="phones">
            <div v-for="(p, i) in contact.phones" :key="i" class="phones__row">
              <input v-model="contact.phones[i]" class="field__input" placeholder="8 (4742) ..." />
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
            <button type="button" class="link-btn" @click="addPhone">+ телефон</button>
            <span class="field__hint">
              Этот телефон показывается в нижней кнопке модуля «Услуги» («Не нашли подходящую
              услугу?»). Если ничего не выбрано — берётся первый номер сверху.
            </span>
          </div>
        </div>

        <div class="field field--full">
          <span class="field__label">Часы работы</span>

          <!-- Mode picker: daily ↔ weekly. Radio uses the shared UI
               primitive so the look matches the rest of the admin. -->
          <div class="hours-mode">
            <Radio v-model="hoursMode" value="daily" label="Ежедневно одинаково" />
            <Radio v-model="hoursMode" value="weekly" label="По дням недели" />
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
              <span class="hours-bulk__label">Применить ко всем дням:</span>
              <input
                type="time"
                class="field__input hours-bulk__time"
                :value="bulkStart"
                @input="bulkStart = ($event.target as HTMLInputElement).value"
              />
              <span class="hours-bulk__sep">–</span>
              <input
                type="time"
                class="field__input hours-bulk__time"
                :value="bulkEnd"
                @input="bulkEnd = ($event.target as HTMLInputElement).value"
              />
              <Btn variant="primary" size="sm" @click="applyBulk">Применить</Btn>
            </div>
          </div>

          <span class="field__hint">
            <strong>Предпросмотр:</strong> {{ formatWorkingHours(contact.workingHours) }}
          </span>
        </div>

        <div class="field field--full">
          <span class="field__label">Соцсети</span>
          <div class="socials-list">
            <div v-for="(url, key) in contact.socials" :key="key" class="socials-list__row">
              <span class="socials-list__label">{{ key }}</span>
              <input
                v-model="contact.socials[key]"
                class="field__input"
                :placeholder="`https://${key}.com/...`"
              />
              <IconBtn danger :aria-label="`Удалить ${key}`" @click="removeSocial(String(key))"
                >✕</IconBtn
              >
            </div>
            <button type="button" class="link-btn" @click="addSocial">+ сеть</button>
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
            Яндекс.Карты бесплатно, генерируются по адресу автоматически. Можно скрыть или вставить
            свой iframe.
          </p>
        </div>
        <Btn variant="primary" :loading="saving.map" @click="saveMap">
          {{ saving.map ? 'Сохраняем…' : 'Сохранить' }}
        </Btn>
      </header>
      <Flash v-if="message.map" :type="message.map.type">{{ message.map.text }}</Flash>

      <div class="grid">
        <Field label="Провайдер">
          <select v-model="map_.provider" class="field__input">
            <option value="yandex">Яндекс.Карты (по адресу, бесплатно)</option>
            <option value="custom">Кастомный iframe</option>
            <option value="hidden">Скрыть карту</option>
          </select>
        </Field>
        <Field v-if="map_.provider !== 'hidden'" label="Масштаб">
          <input v-model.number="map_.zoom" type="number" min="1" max="21" class="field__input" />
        </Field>

        <Field
          v-if="map_.provider === 'custom'"
          label="URL iframe (любой провайдер)"
          class="field--full"
          hint="Вставьте полный src из встраивания любого картографического сервиса."
        >
          <input
            v-model="map_.iframeUrl"
            class="field__input"
            placeholder="https://yandex.ru/map-widget/v1/?text=г.%20Липецк&z=15"
          />
        </Field>

        <div v-if="mapPreviewSrc" class="map-preview" style="grid-column: 1 / -1">
          <p class="map-preview__caption">Предпросмотр</p>
          <iframe :src="mapPreviewSrc" loading="lazy" />
        </div>
      </div>
    </section>

    <!-- ====== VISIBILITY ======
         Moved to the admin Services page (pages/admin/ServicesPage.vue)
         where the data it controls lives. The card used to live here;
         it's intentionally absent now. -->

    <!-- ====== CTA ====== -->
    <section class="card">
      <header class="card__head">
        <div>
          <h2>Кнопка «Записаться онлайн»</h2>
          <p>
            Один источник для тулбара и блока «Готовы записаться». Везде одинаковый текст и ссылка.
          </p>
        </div>
        <Btn variant="primary" :loading="saving.cta" @click="saveCta">
          {{ saving.cta ? 'Сохраняем…' : 'Сохранить' }}
        </Btn>
      </header>
      <Flash v-if="message.cta" :type="message.cta.type">{{ message.cta.text }}</Flash>

      <div class="grid">
        <Field label="Текст кнопки">
          <input v-model="cta.ctaLabel" class="field__input" :placeholder="DEFAULT_BOOKING_LABEL" />
        </Field>
        <Field
          label="Ссылка (URL)"
          class="field--full"
          hint="Куда ведёт кнопка: запись через Dikidi, WhatsApp, прямой телефон — что угодно."
        >
          <input
            v-model="cta.ctaUrl"
            class="field__input"
            placeholder="https://dikidi.ru/#widget=..."
          />
        </Field>

        <div class="cta-toggles">
          <strong class="cta-toggles__heading">Показывать на:</strong>
          <label class="check">
            <input type="checkbox" v-model="cta.ctaShowInToolbar" />
            <span>Тулбар (вверху страницы)</span>
          </label>
          <label class="check">
            <input type="checkbox" v-model="cta.ctaShowInHero" />
            <span>Баннерный блок (главная)</span>
          </label>
          <label class="check">
            <input type="checkbox" v-model="cta.ctaShowInCtaStripBlock" />
            <span>Блок «Готовы записаться» (главная)</span>
          </label>
          <label class="check">
            <input type="checkbox" v-model="cta.ctaShowInFooter" />
            <span>Футер (внизу страницы)</span>
          </label>
        </div>
      </div>
    </section>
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
  max-width: 880px;
}

/* Field wrapper modifiers: spans the full grid row. */
.field--full {
  grid-column: 1 / -1;
}

/* CTA toggles row (replaces an inline style block). */
.cta-toggles {
  grid-column: 1 / -1;
  display: flex;
  gap: 1.5rem;
  flex-wrap: wrap;
  align-items: center;
  padding: 0.5rem 0;
}
.cta-toggles__heading {
  font-size: 0.8rem;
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
  grid-template-columns: auto 1fr 1fr;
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
  box-shadow: 0 4px 14px -4px rgba(0, 0, 0, 0.4);
  transition:
    transform 0.15s ease,
    box-shadow 0.15s ease;
}
.accent-picker__swatch-wrap:hover {
  transform: translateY(-1px);
  box-shadow: 0 6px 18px -4px rgba(0, 0, 0, 0.5);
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
  grid-template-columns: repeat(8, 1fr);
  gap: 0.4rem;
}
.accent-picker__preset {
  width: 100%;
  aspect-ratio: 1;
  border-radius: 6px;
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
  .accent-picker__presets {
    grid-template-columns: repeat(8, 1fr);
  }
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 1rem;
  /* Horizontal padding is now provided by .card > :not(.card__head) so
     every block in the settings area gets the same gutter. */
  padding-top: 0.25rem;
}
@media (min-width: 701px) {
  .grid {
    padding-bottom: 0.25rem;
  }
}
.grid--two {
  grid-template-columns: 1fr 1fr;
  padding-bottom: 0.5rem;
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
.phones__row .field__input,
.socials-list__row .field__input {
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
  font-size: 0.72rem;
  color: var(--color-text-secondary);
  cursor: pointer;
  padding: 0.25rem 0.5rem;
  border-radius: var(--radius-sm);
  border: 1px solid var(--color-border);
  white-space: nowrap;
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
    grid-template-columns: 1fr 1fr;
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
  max-width: 110px;
  padding: 0.4rem 0.5rem;
  font-size: 0.85rem;
}
.hours-bulk__sep {
  color: var(--color-text-muted);
  padding-bottom: 0.4rem;
}
.socials-list__label {
  font-size: 0.8rem;
  color: var(--color-text-muted);
  text-transform: capitalize;
  min-width: 90px;
}

.hours-table {
  display: grid;
  grid-template-columns: 60px 1fr 1fr 80px;
  gap: 0.5rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 0.6rem 0.75rem;
  background: var(--color-surface-2);
}
.hours-table__head {
  display: contents;
  font-size: 0.7rem;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: var(--color-text-muted);
  font-weight: 600;
}
.hours-table__head > span {
  padding: 0 0.4rem 0.4rem;
  border-bottom: 1px solid var(--color-border);
}
.hours-table__row {
  display: contents;
}
.hours-table__row > .hours-table__day {
  padding: 0.4rem 0.4rem 0;
  font-weight: 600;
  font-size: 0.9rem;
}
.hours-table__row .field__input {
  padding: 0.35rem 0.5rem;
  font-size: 0.85rem;
}
.check {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.8rem;
  padding-top: 0.4rem;
}
.check input {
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

.vis-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.4rem;
  padding: 1.25rem 1.5rem 1.5rem;
}
.toggle-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.75rem;
  background: var(--color-surface-2);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  font-size: 0.875rem;
  cursor: pointer;
}
.toggle-row:hover {
  border-color: var(--color-accent);
}
.toggle-row input {
  accent-color: var(--color-accent);
  width: 18px;
  height: 18px;
}

@media (max-width: 700px) {
  .grid {
    grid-template-columns: 1fr;
  }
  .grid--two {
    grid-template-columns: 1fr;
  }
  .hours-table {
    grid-template-columns: 50px 1fr 1fr 60px;
    gap: 0.35rem;
    font-size: 0.85rem;
  }
}
</style>
