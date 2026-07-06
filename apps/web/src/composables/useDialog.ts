/**
 * useDialog — tiny imperative API for blocking confirmations and
 * non-blocking alerts in the admin. Replaces the native window
 * .alert() / .confirm() / .prompt() trio with a styled modal so
 * the operator doesn't get a stock browser dialog mid-flow.
 *
 * The dialog itself is rendered by components/ui/ConfirmDialog.vue
 * once (mounted in AdminLayout), driven by the shared ref below.
 *
 * Usage:
 *   const dialog = useDialog();
 *   if (await dialog.confirm({ title: 'Удалить?', message: '…' })) { ... }
 *   await dialog.alert({ title: 'Сохранено', message: '…' });
 */
import { ref } from 'vue';

export interface ConfirmOptions {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: 'default' | 'danger';
}

export interface AlertOptions {
  title: string;
  message: string;
  okLabel?: string;
}

type DialogKind = 'confirm' | 'alert';

interface DialogState {
  kind: DialogKind;
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  okLabel: string;
  variant: 'default' | 'danger';
  resolve: ((v: boolean) => void) | null;
}

// Single shared state across all callers. ConfirmDialog.vue reads
// from this and writes back via the returned promise.
const state = ref<DialogState>({
  kind: 'confirm',
  open: false,
  title: '',
  message: '',
  confirmLabel: 'Подтвердить',
  cancelLabel: 'Отмена',
  okLabel: 'OK',
  variant: 'default',
  resolve: null,
});

function openConfirm(opts: ConfirmOptions): Promise<boolean> {
  return new Promise((resolve) => {
    state.value = {
      kind: 'confirm',
      open: true,
      title: opts.title,
      message: opts.message,
      confirmLabel: opts.confirmLabel ?? 'Подтвердить',
      cancelLabel: opts.cancelLabel ?? 'Отмена',
      okLabel: 'OK',
      variant: opts.variant ?? 'default',
      resolve,
    };
  });
}

function openAlert(opts: AlertOptions): Promise<void> {
  return new Promise((resolve) => {
    state.value = {
      kind: 'alert',
      open: true,
      title: opts.title,
      message: opts.message,
      confirmLabel: '',
      cancelLabel: '',
      okLabel: opts.okLabel ?? 'OK',
      variant: 'default',
      // For alert we still use the same boolean channel; `true`
      // means "user dismissed it" (no separate cancel).
      resolve: () => {
        resolve();
        return true;
      },
    };
  });
}

/**
 * Called by ConfirmDialog.vue's button handlers. Resolves the
 * waiting promise with the user's choice and closes the modal.
 */
function answer(value: boolean): void {
  const r = state.value.resolve;
  state.value.open = false;
  state.value.resolve = null;
  if (r) r(value);
}

/**
 * Shorthand for the most common confirmation pattern: "Are you sure
 * you want to delete X?" with a red confirm button.
 */
function confirmDanger(opts: { title: string; message: string; confirmLabel?: string }): Promise<boolean> {
  return openConfirm({
    title: opts.title,
    message: opts.message,
    confirmLabel: opts.confirmLabel ?? 'Удалить',
    cancelLabel: 'Отмена',
    variant: 'danger',
  });
}

export function useDialog() {
  return {
    state,
    confirm: openConfirm,
    confirmDanger,
    alert: openAlert,
    answer,
  };
}
