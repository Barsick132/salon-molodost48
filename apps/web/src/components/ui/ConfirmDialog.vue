<script setup lang="ts">
import { ref, watch, onBeforeUnmount } from 'vue';
import { useDialog } from '@/composables/useDialog';
import Btn from './Btn.vue';

const { state, answer } = useDialog();
const dialog = ref<HTMLDialogElement>();
watch(
  () => state.value.open,
  (open) => {
    if (open) dialog.value?.showModal();
    else dialog.value?.close();
  },
  { flush: 'post' },
);
onBeforeUnmount(() => {
  if (state.value.open) answer(false);
});
</script>

<template>
  <dialog
    ref="dialog"
    class="dlg"
    aria-labelledby="dlg-title"
    aria-describedby="dlg-description"
    @cancel.prevent="answer(false)"
    @click.self="answer(false)"
  >
    <div class="dlg__body">
      <h3 id="dlg-title" class="dlg__title">{{ state.title }}</h3>
      <p id="dlg-description" class="dlg__message">{{ state.message }}</p>
      <div class="dlg__actions">
        <template v-if="state.kind === 'confirm'">
          <Btn variant="ghost" autofocus @click="answer(false)">{{ state.cancelLabel }}</Btn>
          <Btn variant="primary" :data-variant="state.variant" @click="answer(true)">{{
            state.confirmLabel
          }}</Btn>
        </template>
        <Btn v-else variant="primary" autofocus @click="answer(true)">{{ state.okLabel }}</Btn>
      </div>
    </div>
  </dialog>
</template>

<style scoped>
.dlg::backdrop {
  background: rgb(34 13 22 / 52%);
  backdrop-filter: blur(2px);
}
.dlg {
  margin: auto;
  width: min(440px, calc(100% - 2rem));
  background: var(--color-surface-1);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  overflow-wrap: anywhere;
}
.dlg__body {
  padding: 1.5rem;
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
  color: var(--on-danger);
  background: var(--color-danger);
  border-color: var(--color-danger);
}
.dlg__actions [data-variant='danger']:hover {
  background: color-mix(in srgb, var(--color-danger) 88%, var(--color-text-primary));
  border-color: transparent;
}
</style>
