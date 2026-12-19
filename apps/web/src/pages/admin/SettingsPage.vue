<script setup lang="ts">
import { Download, Plus, Trash2 } from '@lucide/vue';
import { useAuthStore } from '@/stores/auth';
import { ref, computed, onMounted, onBeforeUnmount, toRaw, watch, defineAsyncComponent } from 'vue';
import { api, ApiError } from '@/api/client';
import { mapEmbedUrl, useSiteStore, type SiteSettings } from '@/stores/site';
import {
  defaultDistrict,
  forAddress,
  localAddress,
  matchesAddress,
} from '@/components/map/location';
import { exactHouse, type Place } from '@/components/map/geocode';
import { findHouses } from '@/components/map/search';
import MapAddress from '@/components/admin/MapAddress.vue';
import type { DistrictMap, MapOrigin } from '@molodost/shared';
import PaletteEditor from '@/components/admin/PaletteEditor.vue';
import Lookup from '@/components/ui/Lookup.vue';
import { networkOptions, socialRows } from '@/utils/socials';
import { notifyPalettesSaved } from '@/utils/theme';
import {
  Btn,
  Field,
  Flash,
  IconBtn,
  ImageUploader,
  Radio,
  Checkbox,
  NativeSelect,
} from '@/components/ui';
import {
  DEFAULT_DIKIDI_URL,
  DEFAULT_BOOKING_LABEL,
  DEFAULT_BRAND_NAME,
  DEFAULT_BRAND_TAGLINE,
  DEFAULT_PALETTES,
  type ThemePalettes,
  paletteIssue,
  DEFAULT_WORKING_HOURS,
  DAYS_OF_WEEK,
  formatWorkingHours,
  makeDefaultWeekly,
  WorkingHours,
  ContactDto,
  networkForUrl,
} from '@molodost/shared';

const site = useSiteStore();
const auth = useAuthStore();
const loading = ref(true);
const loadError = ref(false);
const messages = {
  palettes: 'Палитры сохранены',
  brand: 'Бренд сохранён',
  contact: 'Контакты сохранены',
  map: 'Настройки карты сохранены',
  cta: 'Кнопка «Записаться онлайн» обновлена',
};
type Section = keyof typeof messages;
let draftRevisions: NonNullable<SiteSettings['sectionRevisions']> = {};
const saving = ref<Section | null>(null);
const message = ref<Partial<Record<Section, { type: 'ok' | 'error' | 'info'; text: string }>>>({});
const uploadError = ref<string | null>(null);
const palettes = ref<ThemePalettes>(structuredClone(DEFAULT_PALETTES));
// Follow saves in another tab without replacing an in-progress local draft.
watch(
  () => site.settings.palettes,
  (next, previous) => {
    if (loading.value || saving.value === 'palettes') return;
    const saved = JSON.stringify(previous);
    if (JSON.stringify(palettes.value) === saved) {
      draftRevisions.palettes = site.settings.sectionRevisions?.palettes;
      if (JSON.stringify(next) === saved) return;
      palettes.value = structuredClone(toRaw(next));
    }
  },
);
const paletteError = computed(() => {
  const light = paletteIssue(palettes.value.light);
  if (light) return 'Светлая тема. ' + light;
  const dark = paletteIssue(palettes.value.dark);
  return dark ? 'Тёмная тема. ' + dark : null;
});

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
  socials: [] as { key: string; url: string }[],
});

const unusedNetworks = computed(() =>
  networkOptions.filter(({ key }) => !contact.value.socials.some((row) => row.key === key)),
);
const networkFields = computed(() =>
  contact.value.socials.map((row, i, rows) => {
    const { key, url } = row;
    const selected = networkOptions.find((option) => option.key === key);
    const options = networkOptions.filter(
      (option) => option === selected || unusedNetworks.value.includes(option),
    );
    let issue = '';
    if (!selected) issue = 'Выберите соцсеть из списка или удалите эту ссылку.';
    else if (rows.some((row, j) => j < i && row.key === key)) issue = 'Эта соцсеть уже добавлена.';
    else if (networkForUrl(url)?.key !== key)
      issue =
        'Укажите ссылку на профиль в сети «' + selected.label + '». Например, ' + selected.example;
    return { row, selected, options, issue };
  }),
);
const showNetworkErrors = ref(false);
function addNetwork() {
  const first = unusedNetworks.value[0];
  if (first) contact.value.socials.push({ key: first.key, url: '' });
}

const DistrictMapEditor = defineAsyncComponent(
  () => import('@/components/admin/DistrictMapEditor.vue'),
);
const DraftMap = defineAsyncComponent(() => import('@/components/map/SalonMap.vue'));
const checkingDraft = ref(false);
const mapSection = ref<HTMLElement>();
function showMapSearch() {
  mapSection.value?.focus({ preventScroll: true });
  mapSection.value?.scrollIntoView({ block: 'start' });
}
const preview = ref<DistrictMap>();
const suggestions = ref<{ address: string; places: Place[] }>();
watch(
  () => contact.value.address,
  () => {
    preview.value = undefined;
  },
);
function previewAddress(origin?: MapOrigin) {
  preview.value = defaultDistrict(contact.value.address.trim(), site.settings.map.district, origin);
}
const mapUploading = ref(false);
const pendingLocation = ref(false);
const supportsDistrict = import.meta.env.MODE === 'sites' || import.meta.env.DEV;
const map_ = ref({
  district: defaultDistrict(''),
  provider: 'yandex' as SiteSettings['map']['provider'],
  iframeUrl: '',
  zoom: 15,
});
const savedAddress = computed(() => site.settings.contact.address);
const addressDraft = computed(() => contact.value.address.trim() !== savedAddress.value);
const located = computed(() => matchesAddress(map_.value.district, savedAddress.value));
const lookup = new AbortController();
onBeforeUnmount(() => lookup.abort());
watch(savedAddress, (address) => {
  if (loading.value) return;
  const fresh = forAddress(address, site.settings.map.district);
  const { imageUrl, marker, level } = map_.value.district;
  map_.value.district = { ...fresh, imageUrl, marker, level };
});
const mapPreviewSrc = computed(() =>
  mapEmbedUrl({ ...map_.value, hidden: false }, site.settings.contact.address),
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
const drafts = { palettes, brand, contact, map: map_, cta };
for (const [section, form] of Object.entries(drafts)) {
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
    if (site.error || !site.settings.loaded) {
      loadError.value = true;
      return;
    }
    // A draft must not mutate public data before the owner clicks Save.
    const pub: SiteSettings = JSON.parse(JSON.stringify(site.settings));
    draftRevisions = { ...pub.sectionRevisions };
    brand.value = {
      brandName: pub.brand.name,
      brandTagline: pub.brand.tagline,
      seoTitle: pub.seo.title || '',
      seoDescription: pub.seo.description || '',
      logoUrl: pub.logoUrl || '',
      faviconUrl: pub.faviconUrl || '',
    };
    palettes.value = pub.palettes;
    const { address, phones, servicesPhone, email, workingHours, socials } = pub.contact;
    contact.value = {
      address,
      phones: phones.length ? phones : [''],
      servicesPhoneIndex: phones.indexOf(servicesPhone),
      email,
      workingHours:
        typeof workingHours === 'object' ? workingHours : structuredClone(DEFAULT_WORKING_HOURS),
      socials: socialRows(socials),
    };
    map_.value = {
      district: forAddress(pub.contact.address, pub.map.district),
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
  const submitted = JSON.stringify(drafts[section].value);
  saving.value = section;
  delete message.value[section];
  try {
    const newAddress =
      section === 'contact' && 'address' in body && typeof body.address === 'string'
        ? body.address
        : '';
    const moving = newAddress !== '' && newAddress !== savedAddress.value;
    const checking = moving && supportsDistrict && site.settings.map.provider === 'salon';
    let unavailable = false;
    if (checking) {
      suggestions.value = undefined;
      if (preview.value?.address === newAddress) {
        body = { ...body, mapOrigin: preview.value.origin };
      } else if (!localAddress(newAddress)) {
        // Don't hold a database write open while waiting for the address search.
        const options = await findHouses(newAddress, lookup.signal).catch(() => {
          unavailable = true;
          return [];
        });
        if (lookup.signal.aborted) return;
        if (JSON.stringify(drafts.contact.value) !== submitted)
          return showError(
            'contact',
            'Контакты изменились во время поиска. Проверьте адрес и сохраните ещё раз.',
          );
        const point = exactHouse(options);
        if (!point && options.length) suggestions.value = { address: newAddress, places: options };
        body = { ...body, mapOrigin: point };
      }
    }
    const saved = await api<{ sectionRevision?: number; mapRevision?: number }>(
      '/admin/site/' + section,
      {
        method: 'PUT',
        body,
        headers:
          import.meta.env.MODE === 'sites'
            ? {
                'If-Match': String(draftRevisions[section] ?? 0),
                ...(moving && { 'If-Map-Match': String(draftRevisions.map ?? 0) }),
              }
            : undefined,
      },
    );
    if (saved?.sectionRevision != null) draftRevisions[section] = saved.sectionRevision;
    if (saved?.mapRevision != null) draftRevisions.map = saved.mapRevision;
    if (section === 'palettes') notifyPalettesSaved();
    await site.fetch(true);
    if (JSON.stringify(drafts[section].value) !== submitted) {
      message.value[section] = {
        type: 'info',
        text: 'Предыдущая версия сохранена. Чтобы сохранить новые изменения, нажмите «Сохранить» ещё раз.',
      };
      return;
    }
    if (site.error)
      return showError(section, 'Сохранено. Обновите страницу, чтобы загрузить изменения.');
    message.value[section] = { type: 'ok', text: messages[section] };
    if (checking && site.settings.map.provider === 'salon') {
      preview.value = undefined;
      message.value.contact = {
        type: 'ok',
        text: located.value
          ? 'Контакты и карта обновлены. Проверьте положение метки в разделе «Карта».'
          : unavailable
            ? 'Контакты сохранены. Сервис поиска недоступен. Повторите поиск в разделе «Карта» или укажите координаты.'
            : suggestions.value?.places.length
              ? 'Контакты сохранены. Выберите найденную точку в разделе «Карта» и сохраните её.'
              : 'Контакты сохранены. Точное совпадение не найдено. Проверьте адрес или укажите координаты в разделе «Карта».',
      };
    }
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
  const invalid = networkFields.value.find(({ issue }) => issue);
  showNetworkErrors.value = !!invalid;
  if (invalid) return showError('contact', invalid.issue);
  const body = ContactDto.safeParse({
    address: address.trim(),
    phones: cleaned,
    servicesPhone: selected || cleaned[0] || '',
    email: email.trim(),
    workingHours,
    socials: Object.fromEntries(socials.map(({ key, url }) => [key, url])),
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
  if (provider === 'salon') {
    const district = map_.value.district;
    if (district.marker === 'image' && !district.imageUrl)
      return showError('map', 'Загрузите иконку или выберите готовую метку.');
    if (addressDraft.value || !located.value)
      return showError('map', 'Сначала сохраните адрес и укажите точку для него.');
    return save('map', { provider, district });
  }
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
      <section class="card">
        <header class="card__head">
          <div>
            <h2>Дизайн</h2>
            <p>
              Палитры общие для сайта и админки. Выберите палитру для редактирования здесь, а тему
              для себя — в верхней панели.
            </p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'palettes'"
            :disabled="!!saving || !!paletteError"
            @click="save('palettes', { palettes })"
          >
            {{ saving === 'palettes' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.palettes" :type="message.palettes.type">
          {{ message.palettes.text }}
        </Flash>
        <PaletteEditor v-model="palettes" :disabled="saving === 'palettes'" :error="paletteError" />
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
      <section class="card contacts-settings">
        <header class="card__head">
          <div>
            <h2>Контакты</h2>
            <p>Адрес, телефоны, email, часы работы, соцсети</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'contact'"
            :disabled="!!saving || checkingDraft || pendingLocation || mapUploading"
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
            <input
              v-model.trim="contact.address"
              :disabled="mapUploading"
              maxlength="300"
              class="field__input"
            />
          </Field>
          <Field label="Email">
            <input v-model.trim="contact.email" maxlength="160" type="email" class="field__input" />
          </Field>

          <div
            v-if="
              addressDraft &&
              contact.address.trim() &&
              supportsDistrict &&
              site.settings.map.provider === 'salon'
            "
            class="address-check field--full"
          >
            <MapAddress
              :key="contact.address"
              draft
              :address="contact.address"
              :point="preview"
              :saving="!!saving"
              v-model:pending="checkingDraft"
              @locate="previewAddress"
            />
            <DraftMap
              v-if="preview"
              :key="preview.address"
              :config="preview"
              :brand="site.settings.brand.name"
              :logo="site.settings.logoUrl"
              preview
            />
          </div>
          <div
            v-else-if="supportsDistrict && map_.provider === 'salon' && !addressDraft && !located"
            class="field--full field__hint"
          >
            У сохранённого адреса пока нет метки.
            <button class="link-btn" type="button" @click="showMapSearch">
              Перейти к поиску на карте
            </button>
          </div>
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
                <IconBtn
                  danger
                  :aria-label="`Удалить телефон ${i + 1}`"
                  title="Удалить телефон"
                  @click="removePhone(i)"
                >
                  <Trash2 :size="18" aria-hidden="true" />
                </IconBtn>
              </div>
              <button
                type="button"
                class="link-btn"
                v-if="contact.phones.length < 10"
                @click="contact.phones.push('')"
              >
                <Plus :size="16" aria-hidden="true" />
                Добавить телефон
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
              <div v-for="(field, i) in networkFields" :key="i" class="socials-list__row">
                <Field label="Соцсеть" as="div">
                  <Lookup
                    v-model="field.row.key"
                    label="Соцсеть"
                    placeholder="Выберите сеть"
                    :options="field.options"
                  />
                </Field>
                <Field label="Ссылка на профиль">
                  <input
                    class="field__input"
                    type="url"
                    v-model.trim="field.row.url"
                    :placeholder="field.selected?.example ?? 'https://'"
                    :aria-invalid="showNetworkErrors && !!field.issue"
                    :aria-describedby="
                      showNetworkErrors && field.issue ? 'social-error-' + i : undefined
                    "
                    maxlength="2048"
                  />
                </Field>
                <IconBtn
                  danger
                  :aria-label="`Удалить сеть ${field.selected?.label || i + 1}`"
                  title="Удалить сеть"
                  @click="contact.socials.splice(i, 1)"
                >
                  <Trash2 :size="18" aria-hidden="true" />
                </IconBtn>
                <p
                  v-if="showNetworkErrors && field.issue"
                  :id="'social-error-' + i"
                  class="social-error"
                >
                  {{ field.issue }}
                </p>
              </div>
              <button
                v-if="unusedNetworks.length"
                type="button"
                class="link-btn"
                @click="addNetwork"
              >
                <Plus :size="16" aria-hidden="true" />
                Добавить соцсеть
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- ====== MAP ====== -->
      <section ref="mapSection" class="card map-section" tabindex="-1" aria-label="Настройка карты">
        <header class="card__head">
          <div>
            <h2>Карта</h2>
            <p>Выберите, как показать салон на странице «Контакты».</p>
          </div>
          <Btn
            variant="primary"
            :loading="saving === 'map'"
            :disabled="
              !!saving ||
              mapUploading ||
              (map_.provider === 'salon' && (addressDraft || !located || pendingLocation))
            "
            @click="saveMap"
          >
            {{ saving === 'map' ? 'Сохраняем…' : 'Сохранить' }}
          </Btn>
        </header>
        <Flash v-if="message.map" :type="message.map.type">{{ message.map.text }}</Flash>

        <div class="grid grid--two">
          <Field label="Провайдер">
            <NativeSelect v-model="map_.provider" :disabled="mapUploading" aria-label="Провайдер">
              <option v-if="supportsDistrict" value="salon">Карта салона</option>
              <option value="yandex">Яндекс Карты по адресу</option>
              <option value="custom">Своя карта</option>
              <option value="hidden">Скрыть карту</option>
            </NativeSelect>
          </Field>
          <Field v-if="map_.provider === 'salon'" label="Подпись к метке">
            <input
              v-model="map_.district.note"
              class="field__input"
              aria-label="Подпись к метке"
              maxlength="100"
              placeholder="Например, вход со двора"
            />
          </Field>
          <template v-if="map_.provider === 'salon'">
            <p v-if="addressDraft" class="field--full field__hint" role="status">
              Адрес ещё не сохранён. Сохраните «Контакты», чтобы обновить карту.
            </p>
            <DistrictMapEditor
              v-else
              :key="savedAddress"
              :initial-places="
                suggestions?.address === savedAddress ? suggestions.places : undefined
              "
              v-model="map_.district"
              v-model:uploading="mapUploading"
              v-model:pending="pendingLocation"
              :saving="!!saving"
            />
          </template>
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
      <section v-if="auth.user?.role === 'owner'" class="card">
        <header class="card__head">
          <div>
            <h2>Выгрузка данных</h2>
            <p>
              Сохранённые настройки, разделы и архивы, статистика и журнал действий. В файле только
              ссылки на фото и видео. Храните его в защищённом месте.
            </p>
          </div>
          <a class="export-link" href="/api/admin/site/backup" download="molodost-backup.json">
            <Download :size="18" aria-hidden="true" /> Скачать JSON
          </a>
        </header>
      </section>
    </template>
  </div>
</template>

<style scoped>
.export-link {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  min-height: 44px;
  white-space: nowrap;
  color: inherit;
  font-weight: 600;
  text-underline-offset: 4px;
}
.map-section {
  scroll-margin-top: 5rem;
}
.address-check {
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.75rem;
  container-type: inline-size;
  min-width: 0;
}
.address-check :deep(.salon-map) {
  border-radius: var(--radius-md);
  height: 22rem;
  min-height: 18rem;
}
/*
 * Reusable primitives (.field, .btn, .icon-btn, .image-uploader,
 * .flash, .link-btn, .page-head, .card, .spinner) live in
 * apps/web/src/styles/admin.css and are loaded once globally.
 *
 * This <style> block keeps only what's page-specific to
 * SettingsPage: grids, phones/socials rows,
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
.phones .link-btn,
.socials-list .link-btn {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  min-height: 44px;
}
.phones .icon-btn,
.socials-list .icon-btn {
  width: 44px;
  height: 44px;
}
.phones__row {
  display: flex;
  gap: 0.4rem;
  align-items: center;
  flex-wrap: wrap;
}
.field,
.field__input {
  min-width: 0;
}
.contacts-settings {
  overflow: visible;
}
.contacts-settings .card__head {
  border-radius: var(--radius-lg) var(--radius-lg) 0 0;
}
.socials-list {
  container-type: inline-size;
  gap: 0.85rem;
}
.socials-list__row {
  display: grid;
  grid-template-columns: minmax(14rem, 32%) minmax(0, 1fr) 44px;
  align-items: end;
  gap: 0.5rem;
}
.socials-list__row .field__input {
  min-height: 44px;
}
.social-error {
  grid-column: 1 / -1;
  overflow-wrap: anywhere;
  color: var(--color-danger);
  font-size: 0.875rem;
}
@container (max-width: 33rem) {
  .socials-list__row {
    grid-template-columns: minmax(0, 1fr) 44px;
  }
  .socials-list__row .icon-btn {
    grid-area: 1 / 2;
  }
  .socials-list__row .field:nth-child(2) {
    grid-column: 1 / -1;
  }
}
.phones__row .field__input {
  flex: 1 1 180px;
  min-width: 0;
}
/* Inline label/radio that marks a phone as the booking phone for the
   public Services module. Sits between the input and the delete icon,
   wraps below on narrow viewports to keep the delete button reachable. */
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
  container-type: inline-size;
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}
.hours-week__row {
  display: grid;
  grid-template-columns: auto 1fr;
  align-items: center;
  gap: 0.35rem 0.6rem;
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
  grid-column: 1 / -1;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(100%, 128px), 1fr));
  gap: 0.5rem;
}
.hours-week__times .field__input:disabled {
  opacity: 0.35;
  cursor: not-allowed;
}
@container (min-width: 28rem) {
  .hours-week__row {
    grid-template-columns: 2.25rem auto repeat(2, minmax(0, 1fr));
    grid-template-rows: auto auto;
  }
  /* Keep the weekday and checkbox on the input row, below the time labels. */
  .hours-week__day,
  .hours-week__row > .check {
    grid-row: 2;
  }
  .hours-week__times {
    display: contents;
  }
  .hours-week__times > .field {
    display: grid;
    grid-row: 1 / -1;
    grid-template-rows: subgrid;
    align-self: stretch;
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
.cta-toggles .check {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.875rem;
  padding-top: 0.4rem;
  cursor: pointer;
  min-height: 44px;
}
.cta-toggles .check input {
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
