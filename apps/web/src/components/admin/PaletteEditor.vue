<script setup lang="ts">
import { computed, ref } from 'vue';
import {
  DEFAULT_PALETTES,
  readableInk,
  type ThemeMode,
  type ThemePalette,
  type ThemePalettes,
} from '@molodost/shared';
import { useSiteStore } from '@/stores/site';

defineProps<{ disabled: boolean; error: string | null }>();
const palettes = defineModel<ThemePalettes>({ required: true });
const site = useSiteStore();
const mode = ref<ThemeMode>('light');
const fields = [
  { key: 'background', label: 'Фон сайта' },
  { key: 'surface', label: 'Фон блоков' },
  { key: 'text', label: 'Текст' },
  { key: 'accent', label: 'Акцент' },
  { key: 'footer', label: 'Низ страницы' },
] as const;

const current = computed(() => palettes.value[mode.value]);
const validHex = (color: string) => /^#[0-9a-f]{6}$/i.test(color);

// Incomplete HEX drafts belong in the text input only, never in a style or color picker.
const sample = computed(() => {
  const result = { ...DEFAULT_PALETTES[mode.value] };
  for (const { key } of fields) {
    const value = current.value[key];
    if (validHex(value)) result[key] = value;
  }
  return result;
});

function edit(key: keyof ThemePalette, value: string) {
  palettes.value = { ...palettes.value, [mode.value]: { ...current.value, [key]: value } };
}

function isDefault(theme: ThemeMode) {
  return fields.every(
    ({ key }) =>
      palettes.value[theme][key].toLowerCase() === DEFAULT_PALETTES[theme][key].toLowerCase(),
  );
}

function resetCurrent() {
  palettes.value = { ...palettes.value, [mode.value]: { ...DEFAULT_PALETTES[mode.value] } };
}

function resetBoth() {
  palettes.value = structuredClone(DEFAULT_PALETTES);
}
</script>

<template>
  <div class="editor">
    <div class="modes" role="group" aria-label="Палитра для редактирования">
      <button type="button" :aria-pressed="mode === 'light'" @click="mode = 'light'">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5" />
        </svg>
        Светлая
      </button>
      <button type="button" :aria-pressed="mode === 'dark'" @click="mode = 'dark'">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14Z" />
        </svg>
        Тёмная
      </button>
    </div>

    <div class="workspace">
      <div class="fields">
        <div v-for="{ key, label } in fields" :key="key" class="color-row">
          <label :for="'hex-' + key">{{ label }}</label>
          <div class="swatch" :style="{ backgroundColor: sample[key] }">
            <input
              type="color"
              :disabled="disabled"
              :aria-label="'Выбрать цвет — ' + label"
              :value="sample[key]"
              @input="edit(key, ($event.target as HTMLInputElement).value)"
            />
          </div>
          <input
            :id="'hex-' + key"
            class="field__input field__input--mono"
            :value="current[key]"
            :aria-label="label + ' HEX'"
            :aria-invalid="!validHex(current[key])"
            :aria-describedby="error ? 'palette-error' : undefined"
            :disabled="disabled"
            autocomplete="off"
            spellcheck="false"
            maxlength="7"
            @input="edit(key, ($event.target as HTMLInputElement).value.trim())"
          />
        </div>
        <p v-if="error" id="palette-error" role="alert">{{ error }}</p>
      </div>
      <figure>
        <figcaption>Предпросмотр</figcaption>
        <div class="sample" :style="{ backgroundColor: sample.background, color: sample.text }">
          <div class="sample-main">
            <strong>{{ site.settings.brand.name }}</strong>
            <span v-if="site.settings.brand.tagline">{{ site.settings.brand.tagline }}</span>
            <span
              class="sample-action"
              :style="{ backgroundColor: sample.accent, color: readableInk(sample.accent) }"
              >{{ site.settings.cta.label || 'Кнопка' }}</span
            >
          </div>
          <p :style="{ backgroundColor: sample.surface }">
            {{ site.settings.contact.workingHoursDisplay }}
          </p>
          <p :style="{ backgroundColor: sample.footer, color: readableInk(sample.footer) }">
            {{ site.settings.contact.address }}
          </p>
        </div>
      </figure>
    </div>

    <div class="reset">
      <button type="button" :disabled="disabled || isDefault(mode)" @click="resetCurrent">
        Сбросить палитру
      </button>
      <button
        type="button"
        :disabled="disabled || (isDefault('light') && isDefault('dark'))"
        @click="resetBoth"
      >
        Сбросить обе
      </button>
    </div>
    <p class="hint">
      После изменения или сброса нажмите «Сохранить». Обе палитры сохраняются вместе.
    </p>
  </div>
</template>

<style scoped>
.editor {
  container-type: inline-size;
  font-size: 0.875rem;
}
.modes {
  display: flex;
  gap: 0.25rem;
  padding: 0.25rem;
  border-radius: var(--radius-full);
  width: min(100%, 19rem);
  background: var(--color-surface-2);
}
.modes button {
  display: flex;
  flex: 1;
  align-items: center;
  justify-content: center;
  gap: 0.45rem;
  min-height: 44px;
  border-radius: inherit;
  font-weight: 600;
}
.modes svg {
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-width: 1.7;
}
.modes button:hover {
  background: var(--color-surface-3);
}
.modes button[aria-pressed='true'] {
  color: var(--on-accent);
  background: var(--color-accent);
}
.workspace {
  display: grid;
  grid-template-columns: minmax(17rem, 0.85fr) minmax(0, 1fr);
  gap: clamp(1rem, 5cqi, 4rem);
  margin: 1rem 0 0.5rem;
}
.fields,
.color-row {
  display: grid;
  gap: 0.65rem;
}
.fields {
  align-content: start;
}
.color-row {
  grid-template-columns: 1fr 44px 7rem;
  align-items: center;
  font-weight: 500;
}
.color-row label {
  overflow-wrap: anywhere;
}
.color-row input {
  height: 44px;
}
.color-row input[aria-invalid='true'] {
  border-color: var(--color-danger);
}
.swatch {
  border-radius: var(--radius-md);
  box-shadow: inset 0 0 0 1px rgb(53 25 38 / 20%);
}
.swatch input {
  display: block;
  width: 100%;
  opacity: 0;
  cursor: pointer;
}
.swatch:focus-within,
.swatch:hover {
  outline: 2px solid var(--color-accent);
  outline-offset: 2px;
}
[role='alert'] {
  color: var(--color-danger);
}
figcaption,
.hint {
  color: var(--color-text-muted);
}
.sample {
  margin-top: 0.45rem;
  border-radius: var(--radius-lg);
  border: 1px solid var(--color-border);
  overflow: hidden;
  text-align: center;
  overflow-wrap: anywhere;
}
.sample-main {
  display: grid;
  justify-items: center;
  padding: 1.25rem 0.75rem;
  gap: 0.4rem;
}
.sample strong {
  font: 600 2.45rem/1 var(--display);
  letter-spacing: -0.04em;
}
.sample-action {
  font-weight: 600;
  border-radius: var(--radius-full);
  padding: 0.55rem 1.25rem;
  margin-top: 0.5rem;
}
.sample p {
  padding: 0.7rem;
}
.reset {
  display: flex;
  flex-wrap: wrap;
  column-gap: 1.25rem;
}
.reset button {
  min-height: 44px;
  color: var(--color-accent);
  font-weight: 600;
}
.reset button:disabled {
  color: var(--color-text-muted);
  font-weight: 400;
}
.reset button:not(:disabled):hover {
  text-decoration: underline;
  text-underline-offset: 0.2em;
}
@container (max-width: 36rem) {
  .workspace {
    grid-template-columns: minmax(0, 1fr);
  }
  .color-row {
    grid-template-columns: 1fr 44px 6.5rem;
    gap: 0.5rem;
  }
}
</style>
