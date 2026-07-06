import { describe, it, expect } from 'vitest';
import { nextTick } from 'vue';
import { useDialog } from '@/composables/useDialog';

describe('useDialog — confirm()', () => {
  it('opens with the supplied options and resolves true on confirm', async () => {
    const dialog = useDialog();
    expect(dialog.state.value.open).toBe(false);
    const p = dialog.confirm({
      title: 'Удалить?',
      message: 'Точно?',
      confirmLabel: 'Удалить',
      cancelLabel: 'Нет',
      variant: 'danger',
    });
    await nextTick();
    expect(dialog.state.value.open).toBe(true);
    expect(dialog.state.value.title).toBe('Удалить?');
    expect(dialog.state.value.variant).toBe('danger');
    expect(dialog.state.value.confirmLabel).toBe('Удалить');
    expect(dialog.state.value.cancelLabel).toBe('Нет');
    dialog.answer(true);
    await p;
    expect(dialog.state.value.open).toBe(false);
  });

  it('confirmDanger() defaults to danger variant + Russian "Удалить" + "Отмена"', async () => {
    const dialog = useDialog();
    const p = dialog.confirmDanger({ title: 't', message: 'm' });
    await nextTick();
    expect(dialog.state.value.variant).toBe('danger');
    expect(dialog.state.value.confirmLabel).toBe('Удалить');
    expect(dialog.state.value.cancelLabel).toBe('Отмена');
    dialog.answer(false);
    await p;
  });

  it('confirmDanger() honours a custom confirmLabel', async () => {
    const dialog = useDialog();
    const p = dialog.confirmDanger({ title: 't', message: 'm', confirmLabel: 'Сбросить' });
    await nextTick();
    expect(dialog.state.value.confirmLabel).toBe('Сбросить');
    dialog.answer(true);
    await p;
  });

  it('resolves false on cancel', async () => {
    const dialog = useDialog();
    const p = dialog.confirm({ title: 't', message: 'm' });
    await nextTick();
    dialog.answer(false);
    expect(await p).toBe(false);
  });

  it('uses sensible defaults for confirm/cancel labels', async () => {
    const dialog = useDialog();
    const p = dialog.confirm({ title: 't', message: 'm' });
    await nextTick();
    expect(dialog.state.value.confirmLabel).toBe('Подтвердить');
    expect(dialog.state.value.cancelLabel).toBe('Отмена');
    expect(dialog.state.value.variant).toBe('default');
    dialog.answer(true);
    await p;
  });
});

describe('useDialog — alert()', () => {
  it('opens and resolves with no value on dismiss', async () => {
    const dialog = useDialog();
    const p = dialog.alert({ title: 'Сохранено', message: 'Готово' });
    await nextTick();
    expect(dialog.state.value.open).toBe(true);
    expect(dialog.state.value.title).toBe('Сохранено');
    expect(dialog.state.value.kind).toBe('alert');
    dialog.answer(true);
    await p;
    expect(dialog.state.value.open).toBe(false);
  });
});

describe('useDialog — shared state', () => {
  it('the same state is shared across multiple useDialog() callers', async () => {
    const a = useDialog();
    const b = useDialog();
    expect(a.state).toBe(b.state);
    const p = a.confirm({ title: 't', message: 'm' });
    await nextTick();
    expect(b.state.value.open).toBe(true);
    b.answer(false);
    expect(await p).toBe(false);
  });
});
