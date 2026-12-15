<script setup lang="ts">
import { nextTick, ref, watch } from 'vue';
import { useTheme } from '@/utils/theme';

const emit = defineEmits<{ open: [] }>();
const { preference, setPreference } = useTheme();
const themes = {
  system: {
    label: 'Системная',
    icon: 'M4 4h16q2 0 2 2v9q0 2-2 2H4q-2 0-2-2V6q0-2 2-2ZM12 17v4m-4 0h8',
  },
  light: {
    label: 'Светлая',
    icon: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  },
  dark: {
    label: 'Тёмная',
    icon: 'M21 14A9.5 9.5 0 0 1 10 3a9.2 9.2 0 1 0 11 11Z',
  },
};
const open = ref(false);
const picker = ref<HTMLElement>();
const trigger = ref<HTMLButtonElement>();

function dismissOutside(event: Event) {
  if (!picker.value?.contains(event.target as Node)) open.value = false;
}

watch(open, (visible, _, onCleanup) => {
  if (!visible) return;
  document.addEventListener('click', dismissOutside, true);
  document.addEventListener('focusin', dismissOutside);
  onCleanup(() => {
    document.removeEventListener('click', dismissOutside, true);
    document.removeEventListener('focusin', dismissOutside);
  });
});

async function show() {
  open.value = true;
  emit('open');
  await nextTick();
  picker.value?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus();
}

function close() {
  open.value = false;
  trigger.value?.focus();
}

function choose(mode: keyof typeof themes) {
  setPreference(mode);
  close();
}

function navigate(event: KeyboardEvent) {
  const options = Array.from(picker.value!.querySelectorAll<HTMLElement>('[role="option"]'));
  const current = options.indexOf(event.target as HTMLElement);
  const positions: Record<string, number> = {
    Home: 0,
    End: options.length - 1,
    ArrowDown: (current + 1) % options.length,
    ArrowUp: (current + options.length - 1) % options.length,
  };
  const target = positions[event.key];
  if (target === undefined) return;
  event.preventDefault();
  options[target]?.focus();
}
</script>

<template>
  <div ref="picker" class="picker" @keydown.esc="open && close()">
    <button
      ref="trigger"
      type="button"
      class="trigger"
      aria-label="Тема сайта"
      :title="'Тема сайта: ' + themes[preference].label"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="open ? 'site-themes' : undefined"
      @click="open ? close() : show()"
      @keydown.down.prevent="show"
      @keydown.up.prevent="show"
    >
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path :d="themes[preference].icon" />
      </svg>
    </button>
    <div
      v-if="open"
      id="site-themes"
      role="listbox"
      aria-label="Тема сайта"
      class="options"
      @keydown="navigate"
      @keydown.tab="close"
    >
      <button
        v-for="(theme, mode) in themes"
        :key="mode"
        type="button"
        role="option"
        :aria-selected="mode === preference"
        tabindex="-1"
        @click="choose(mode)"
      >
        <svg viewBox="0 0 24 24" aria-hidden="true"><path :d="theme.icon" /></svg>
        {{ theme.label }}
        <svg v-if="mode === preference" class="check" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m4 12 5 5L20 6" />
        </svg>
      </button>
    </div>
  </div>
</template>

<style scoped>
.picker {
  position: relative;
  flex: none;
}
svg {
  width: 1.25rem;
  height: 1.25rem;
  fill: none;
  stroke: currentColor;
  stroke-linecap: round;
  stroke-linejoin: round;
  stroke-width: 1.65;
  flex: none;
}
.trigger {
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  border-radius: 50%;
  color: var(--color-link);
  transition: background-color var(--duration-fast);
}
.trigger:hover,
.trigger[aria-expanded='true'] {
  background: var(--color-surface-3);
}
.options {
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  width: min(13rem, calc(100vw - 96px));
  padding: 0.375rem;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-xl);
  background: var(--color-surface-1);
  box-shadow: 0 12px 36px color-mix(in srgb, var(--color-text-primary) 12%, transparent);
}
.options button {
  display: flex;
  align-items: center;
  gap: 0.7rem;
  width: 100%;
  min-height: 44px;
  padding: 0.5rem 0.65rem;
  border-radius: var(--radius-lg);
  font-size: 0.94rem;
  font-weight: 550;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
  outline-offset: -2px;
  transition: background-color var(--duration-fast);
}
.options button:hover {
  background: var(--color-surface-3);
}
.options button[aria-selected='true'] {
  color: var(--color-link);
  font-weight: 750;
}
.check {
  margin-left: auto;
  stroke-width: 2;
}
</style>
