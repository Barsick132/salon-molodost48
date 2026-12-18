import { describe, expect, it, vi } from 'vitest';
import { useRowDrag } from '../useRowDrag';

describe('useRowDrag', () => {
  const first = { id: 'a', group: 'hair' };
  const second = { id: 'b', group: 'hair' };
  const other = { id: 'c', group: 'nails' };

  function list() {
    const move = vi.fn<(row: typeof first, targetId: string) => void>();
    const drag = useRowDrag(move, (from, to) => from.group === to.group);
    return { ...drag, move };
  }

  it('only highlights a valid target and commits one move per drag', () => {
    const drag = list();
    drag.startDrag(new DragEvent('dragstart'), first);
    expect(drag.dragClasses(first)['is-dragging']).toBe(true);
    const over = new DragEvent('dragover', { cancelable: true });
    drag.dragOver(over, second);
    expect(over.defaultPrevented).toBe(true);
    expect(drag.dragClasses(second)['drop-target']).toBe(true);
    drag.dropOn(second);
    drag.dropOn(second);
    expect(drag.move).toHaveBeenCalledTimes(1);
    expect(drag.move).toHaveBeenCalledWith(first, second.id);
    expect(drag.dragClasses(first)['is-dragging']).toBe(false);
    expect(drag.dragClasses(second)['drop-target']).toBe(false);
  });

  it('ignores external drags, self-drops, other groups and cancelled drags', () => {
    const drag = list();
    drag.dropOn(second);
    for (const target of [first, other]) {
      drag.startDrag(new DragEvent('dragstart'), first);
      const over = new DragEvent('dragover', { cancelable: true });
      drag.dragOver(over, target);
      expect(over.defaultPrevented).toBe(false);
      expect(drag.dragClasses(target)['drop-target']).toBe(false);
      drag.dropOn(target);
    }
    drag.startDrag(new DragEvent('dragstart'), first);
    drag.endDrag();
    drag.dropOn(second);
    expect(drag.move).not.toHaveBeenCalled();
  });
});
