import { mount } from '@vue/test-utils';
import { expect, it, vi } from 'vitest';
import { usePublicRefresh } from '../usePublicRefresh';

it('uses the salon date across midnight and releases timers on unmount', () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-18T20:59:59Z'));
  const refresh = vi.fn();
  const view = mount({
    setup() {
      usePublicRefresh(refresh);
      return () => null;
    },
  });
  try {
    vi.advanceTimersByTime(1200);
    expect(refresh).toHaveBeenCalledWith(true);
    document.dispatchEvent(new Event('visibilitychange'));
    expect(refresh).toHaveBeenLastCalledWith(false);
    view.unmount();
    document.dispatchEvent(new Event('visibilitychange'));
    vi.advanceTimersByTime(86400000);
    expect(refresh).toHaveBeenCalledTimes(2);
  } finally {
    vi.useRealTimers();
  }
});
