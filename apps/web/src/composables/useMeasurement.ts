import {
  computed,
  inject,
  onBeforeUnmount,
  provide,
  ref,
  watch,
  watchPostEffect,
  type InjectionKey,
} from 'vue';
import {
  canMeasure,
  classifyCta,
  choiceKey,
  createMeasurement,
  type Choice,
  type MeasureAction,
  type ViewedPage,
} from '@/utils/measurement';
import type { MetricArea } from '@/types/analytics';
import { validGoogleId } from '@/utils/googleAnalytics';

type PageContext = () => ViewedPage | null;
interface Context {
  open: (view: ViewedPage | null, pending?: PageContext) => void;
  act: MeasureAction;
}
const key: InjectionKey<Context> = Symbol('public-measurement');

// Only PublicLayout provides a counter. Cards in an editor or an iframe are inert.
export function provideMeasurement(guest: () => boolean, google: () => string | undefined) {
  const enabled = computed(() => guest() && canMeasure(window));
  const googleId = computed(() => validGoogleId(google()));
  const choice = ref<Choice>(null);
  let page: ViewedPage | null = null;
  let pendingPage: PageContext | undefined;
  let tracker: ReturnType<typeof createMeasurement> | undefined;
  watch(
    [enabled, googleId],
    ([active, id], _, cleanup) => {
      if (!active) return;
      const instance = createMeasurement(window, id);
      tracker = instance;
      function sync() {
        choice.value = instance.readChoice();
        if (page && choice.value === 'allow') instance.report(page);
      }
      function storage(event: StorageEvent) {
        if (!event.key || event.key === choiceKey) sync();
      }
      sync();
      window.addEventListener('storage', storage);
      window.addEventListener('pageshow', sync);
      document.addEventListener('visibilitychange', sync);
      cleanup(() => {
        instance.stop();
        tracker = undefined;
        window.removeEventListener('storage', storage);
        window.removeEventListener('pageshow', sync);
        document.removeEventListener('visibilitychange', sync);
      });
    },
    { immediate: true },
  );
  provide(key, {
    open(view, pending) {
      page = view;
      pendingPage = pending;
      // An explicit action during loading may already have counted this view.
      if (view || !pending) tracker?.report(view);
    },
    act(action, area, target) {
      tracker?.report(page ?? pendingPage?.() ?? null, action, area, target);
    },
  });
  function choose(value: Exclude<Choice, null>) {
    if (!tracker) return;
    choice.value = tracker.choose(value);
    if (page && choice.value === 'allow') tracker.report(page);
  }
  return { enabled, googleId, choice, choose };
}

// Automatic views wait for content. Known routes may opt into early clicks
// on the already visible header/footer. Never assume an unverified card exists.
export function usePageMeasurement(current: PageContext, pending?: PageContext) {
  const context = inject(key, null);
  if (context) {
    watchPostEffect(() => context.open(current(), pending));
    onBeforeUnmount(() => context.open(null));
  }
  return useMeasure();
}

export function useMeasure(): MeasureAction {
  return inject(key, null)?.act ?? (() => {});
}

export function useCtaMeasurement() {
  const measure = useMeasure();
  return (area: MetricArea, href: string, booking = true) => {
    const event = classifyCta(href, window.location.origin, booking);
    if (event) measure(event.action, area, event.target);
  };
}
