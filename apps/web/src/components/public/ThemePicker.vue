<script setup lang="ts">
import { Check, Moon, Sun, SunMoon } from '@lucide/vue';
import { nextTick, ref, watch } from 'vue';
import { useTheme } from '@/utils/theme';
import { useMeasure } from '@/composables/useMeasurement';

const measure = useMeasure();
defineProps<{ showLabel?: boolean }>();
const emit = defineEmits<{ open: [] }>();
const { preference, setPreference } = useTheme();
const themes = {
  system: { label: 'Системная', icon: SunMoon },
  light: { label: 'Светлая', icon: Sun },
  dark: { label: 'Тёмная', icon: Moon },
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
  measure('theme', 'header');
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
      :class="{ labelled: showLabel }"
      aria-label="Тема сайта"
      :aria-description="themes[preference].label"
      :title="themes[preference].label + ' тема'"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="open ? 'site-themes' : undefined"
      @click="open ? close() : show()"
      @keydown.down.prevent="show"
      @keydown.up.prevent="show"
    >
      <component :is="themes[preference].icon" :size="20" aria-hidden="true" />
      <span v-if="showLabel" class="trigger-label">Тема</span>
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
        <component :is="theme.icon" :size="20" aria-hidden="true" />
        <span>
          {{ theme.label }}
          <small v-if="mode === 'system'" aria-hidden="true">Как на устройстве</small>
        </span>
        <Check v-if="mode === preference" class="check" :size="18" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>

<style scoped>
.picker {
  position: relative;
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
.trigger-label {
  display: none;
}
@media (min-width: 701px) {
  .trigger.labelled {
    display: flex;
    gap: 0.45rem;
    width: auto;
    padding-inline: 0.75rem;
    border-radius: var(--radius-md);
  }
  .trigger-label {
    display: inline;
    font-size: 0.875rem;
    font-weight: 650;
  }
}
.trigger:hover,
.trigger[aria-expanded='true'] {
  background: var(--color-surface-3);
}
.options {
  position: absolute;
  right: 0;
  top: calc(100% + 0.5rem);
  width: min(14rem, calc(100vw - 100px));
  z-index: 1;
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
  text-align: left;
  overflow-wrap: anywhere;
  color: var(--color-text-primary);
  outline-offset: -2px;
  transition: background-color var(--duration-fast);
}
.options small {
  display: block;
  font-size: 0.75rem;
  font-weight: 500;
  color: var(--color-text-muted);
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
}
</style>
