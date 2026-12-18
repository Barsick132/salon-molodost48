import { onBeforeUnmount, onMounted } from 'vue';
import { promotionToday } from '@molodost/shared';

// Calendar boundaries follow the salon in Lipetsk (UTC+3), not the device's time zone.
export function usePublicRefresh(refresh: (newDay: boolean) => void) {
  let day = promotionToday();
  let timer: number;
  function schedule() {
    window.clearTimeout(timer);
    const next = Date.parse(day + 'T00:00:00+03:00') + 86400000;
    timer = window.setTimeout(resume, Math.max(1000, next - Date.now() + 100));
  }
  function resume() {
    if (document.hidden) return;
    const today = promotionToday();
    const changed = today !== day;
    day = today;
    schedule();
    refresh(changed);
  }
  function restore(event: PageTransitionEvent) {
    if (event.persisted) resume();
  }
  onMounted(() => {
    schedule();
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('pageshow', restore);
  });
  onBeforeUnmount(() => {
    window.clearTimeout(timer);
    document.removeEventListener('visibilitychange', resume);
    window.removeEventListener('pageshow', restore);
  });
}
