import { ref, shallowRef } from 'vue';

/** Only accept a drag started on this list's handle, never text or an external file. */
export function useRowDrag<T extends { id: string }>(
  move: (row: T, targetId: string) => void,
  sameGroup: (from: T, to: T) => boolean = () => true,
) {
  const source = shallowRef<T>();
  const overId = ref('');

  function startDrag(event: DragEvent, row: T) {
    source.value = row;
    if (event.dataTransfer) {
      event.dataTransfer.effectAllowed = 'move';
      event.dataTransfer.setData('text/plain', row.id);
    }
  }

  function dragOver(event: DragEvent, row: T) {
    const from = source.value;
    if (!from || from.id === row.id || !sameGroup(from, row)) {
      overId.value = '';
      return;
    }
    event.preventDefault();
    overId.value = row.id;
  }

  function endDrag() {
    source.value = undefined;
    overId.value = '';
  }

  function dropOn(row: T) {
    const from = source.value;
    endDrag();
    if (from && from.id !== row.id && sameGroup(from, row)) move(from, row.id);
  }

  function dragClasses(row: T) {
    return { 'is-dragging': source.value?.id === row.id, 'drop-target': overId.value === row.id };
  }

  return { startDrag, dragOver, endDrag, dropOn, dragClasses };
}
