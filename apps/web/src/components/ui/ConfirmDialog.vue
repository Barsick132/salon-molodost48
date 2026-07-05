<script setup lang="ts">
/**
 * ConfirmDialog — single global instance driven by useDialog().
 *
 * Mounted once in AdminLayout. Reads `state` from useDialog and
 * renders a modal overlay. Backdrop click + Escape act as "cancel"
 * (resolve false). Two variants: default (primary confirm) and
 * danger (red confirm for destructive actions).
 */
import { onMounted, onUnmounted, computed } from 'vue';
import { useDialog } from '@/composables/useDialog';
import Btn from './Btn.vue';

const { state, answer } = useDialog();
const isConfirm = computed(() => state.value.kind === 'confirm');

function onKey(e: KeyboardEvent) {
  if (!state.value.open) return;
  if (e.key === 'Escape') answer(false);
  // Enter as "confirm" only on confirm dialogs; on alerts it just
  // dismisses (which we treat as "true" in the alert resolver).
  if (e.key === 'Enter' && isConfirm.value) answer(true);
}

onMounted(() => window.addEventListener('keydown', onKey));
onUnmounted(() => window.removeEventListener('keydown', onKey));
</script>

<template>
  <Transition name="dlg">
    <div v-if="state.open" class="dlg-backdrop" @click.self="answer(false)">
      <div class="dlg" role="dialog" aria-modal="true" :aria-labelledby="`dlg-title-${state.open}`">
        <h3 class="dlg__title">{{ state.title }}</h3>
        <p class="dlg__message">{{ state.message }}</p>
        <div class="dlg__actions">
          <template v-if="isConfirm">
            <Btn variant="ghost" @click="answer(false)">{{ state.cancelLabel }}</Btn>
            <Btn
              :variant="state.variant === 'danger' ? 'primary' : 'primary'"
              :data-variant="state.variant"
              @click="answer(true)"
            >
              {{ state.confirmLabel }}
            </Btn>
          </template>
          <template v-else>
            <Btn variant="primary" @click="answer(true)">{{ state.okLabel }}</Btn>
          </template>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.dlg-backdrop {
  position: fixed;
  inset: 0;
  background: rgba(0, 0, 0, 0.65);
  backdrop-filter: blur(2px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 1rem;
}
.dlg {
  background: var(--color-surface-1);
  border: 1px solid var(--color-border-strong);
  border-radius: var(--radius-lg);
  padding: 1.5rem;
  max-width: 440px;
  width: 100%;
  box-shadow: 0 20px 50px rgba(0, 0, 0, 0.5);
}
.dlg__title {
  margin: 0 0 0.6rem;
  font-size: 1.05rem;
  font-weight: 600;
  color: var(--color-text-primary);
}
.dlg__message {
  margin: 0 0 1.2rem;
  font-size: 0.9rem;
  line-height: 1.5;
  color: var(--color-text-secondary);
  white-space: pre-line;
}
.dlg__actions {
  display: flex;
  gap: 0.6rem;
  justify-content: flex-end;
  flex-wrap: wrap;
}
/* The "danger" variant re-tints the primary confirm button to the
   danger colour so destructive confirmations are visually obvious. */
.dlg__actions [data-variant='danger'] {
  background: #ef4444;
  border-color: #ef4444;
}
.dlg__actions [data-variant='danger']:hover {
  background: #dc2626;
  border-color: #dc2626;
}
.dlg-enter-active,
.dlg-leave-active {
  transition: opacity 150ms ease;
}
.dlg-enter-active .dlg,
.dlg-leave-active .dlg {
  transition:
    transform 150ms ease,
    opacity 150ms ease;
}
.dlg-enter-from,
.dlg-leave-to {
  opacity: 0;
}
.dlg-enter-from .dlg,
.dlg-leave-to .dlg {
  transform: scale(0.96) translateY(8px);
  opacity: 0;
}
</style>
