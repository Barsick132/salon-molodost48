<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue';
import { computed, nextTick, ref, useId, watch, type Component } from 'vue';

type Choice = { key: string; label: string; icon?: Component };
const props = defineProps<{
  label: string;
  options: readonly Choice[];
  searchable?: boolean;
  placeholder?: string;
}>();
const value = defineModel<string>({ required: true });
const id = useId();
const trigger = ref<HTMLButtonElement>();
const search = ref<HTMLInputElement>();
const list = ref<HTMLElement>();
const open = ref(false);
const above = ref(false);
const query = ref('');
const active = ref(0);
const selected = computed(() => props.options.find((item) => item.key === value.value));
const choices = computed(() => {
  const term = query.value.trim().toLowerCase();
  return term
    ? props.options.filter((item) => item.label.toLowerCase().includes(term))
    : props.options;
});
const activeId = computed(() =>
  open.value && choices.value[active.value] ? id + '-' + active.value : undefined,
);

function show() {
  const rect = trigger.value!.getBoundingClientRect();
  above.value = rect.top > window.innerHeight - rect.bottom;
  active.value = Math.max(
    0,
    choices.value.findIndex((item) => item.key === value.value),
  );
  open.value = true;
  nextTick(() => (search.value ?? trigger.value)?.focus({ preventScroll: true }));
}

function close(restoreFocus = false) {
  open.value = false;
  query.value = '';
  if (restoreFocus) trigger.value?.focus({ preventScroll: true });
}

function choose(item: Choice) {
  value.value = item.key;
  close(true);
}

function navigate(event: KeyboardEvent) {
  const key = event.key;
  if (!open.value) {
    if (key === 'ArrowDown' || key === 'ArrowUp') {
      event.preventDefault();
      show();
    }
    return;
  }
  if (key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    close(true);
  } else if (key === 'Enter' || (key === ' ' && !props.searchable)) {
    event.preventDefault();
    const choice = choices.value[active.value];
    if (choice) choose(choice);
  } else if (['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(key)) {
    event.preventDefault();
    const last = choices.value.length - 1;
    if (key === 'Home') active.value = 0;
    if (key === 'End') active.value = Math.max(0, last);
    if (key === 'ArrowUp') active.value = Math.max(0, active.value - 1);
    if (key === 'ArrowDown' && active.value < last) active.value++;
  }
}

function onBlur(event: FocusEvent) {
  if (!(event.currentTarget as HTMLElement).contains(event.relatedTarget as Node | null)) close();
}

watch(query, () => (active.value = 0));
watch(
  [activeId, choices],
  () => {
    list.value?.children[active.value]?.scrollIntoView({ block: 'nearest' });
  },
  { flush: 'post' },
);
</script>

<template>
  <div class="lookup" @keydown="navigate" @focusout="onBlur">
    <button
      ref="trigger"
      class="field__input lookup__trigger"
      type="button"
      role="combobox"
      :aria-label="label"
      :aria-expanded="open"
      :aria-controls="open ? id : undefined"
      :aria-activedescendant="searchable ? undefined : activeId"
      @click="open ? close() : show()"
    >
      <component v-if="selected?.icon" :is="selected.icon" :size="19" aria-hidden="true" />
      <span>{{ selected?.label ?? placeholder }}</span>
      <ChevronDown class="lookup__arrow" :size="18" aria-hidden="true" />
    </button>
    <div v-if="open" class="lookup__popup" :class="{ above }" @mousedown.prevent>
      <input
        v-if="searchable"
        ref="search"
        v-model="query"
        class="field__input"
        type="search"
        placeholder="Поиск"
        aria-label="Поиск"
        :aria-controls="id"
        :aria-activedescendant="activeId"
        @mousedown.stop
      />
      <div :id="id" ref="list" class="lookup__list" role="listbox" :aria-label="label">
        <div
          v-for="(item, i) in choices"
          :id="id + '-' + i"
          :key="item.key"
          role="option"
          :aria-selected="item.key === value"
          :class="{ active: i === active }"
          @click="choose(item)"
        >
          <component v-if="item.icon" :is="item.icon" :size="19" aria-hidden="true" />
          <span>{{ item.label }}</span>
          <Check v-if="item.key === value" :size="17" aria-hidden="true" />
        </div>
      </div>
      <span v-if="!choices.length" role="status">Ничего не найдено</span>
    </div>
  </div>
</template>

<style scoped>
.lookup {
  position: relative;
  min-width: 0;
}
.lookup__trigger,
.lookup__list [role='option'] {
  display: flex;
  align-items: center;
  gap: 0.55rem;
  min-height: 44px;
  width: 100%;
  text-align: left;
  cursor: pointer;
}
.lookup span {
  flex: 1;
  overflow-wrap: anywhere;
}
.lookup__trigger[aria-expanded='true'] {
  border-color: var(--color-accent);
}
.lookup__arrow {
  color: var(--color-text-secondary);
  flex: none;
}
.lookup__trigger[aria-expanded='true'] .lookup__arrow {
  transform: rotate(180deg);
}
.lookup__popup {
  position: absolute;
  z-index: 1;
  inset-inline: 0;
  top: calc(100% + 0.35rem);
  display: flex;
  flex-direction: column;
  max-height: min(18rem, 34dvh);
  background: var(--color-surface-1);
  border: 1px solid var(--admin-input-border);
  border-radius: var(--radius-lg);
  box-shadow: 0 10px 26px rgb(0 0 0 / 18%);
  padding: 0.3rem;
}
.lookup__popup.above {
  top: auto;
  bottom: calc(100% + 0.35rem);
}
.lookup__list {
  overflow-y: auto;
  overscroll-behavior: contain;
}
.lookup__list [role='option'] {
  border-radius: var(--radius-md);
  padding: 0.45rem 0.5rem;
  font-size: 0.95rem;
}
.lookup__list .active,
.lookup__list [role='option']:hover {
  background: var(--color-surface-3);
}
.lookup__list [aria-selected='true'] {
  color: var(--color-accent);
  font-weight: 650;
}
.lookup__popup [role='status'] {
  padding: 0.6rem;
  color: var(--color-text-muted);
}
</style>
