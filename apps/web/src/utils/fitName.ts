import type { ObjectDirective } from 'vue';

// Measure the widest unbreakable part with the element's own font, tracking
// and text-transform. A phrase can wrap at spaces without shrinking to one line.
function fit(el: HTMLElement) {
  el.style.removeProperty('font-size');
  if (!el.getClientRects().length) return;

  const probe = document.createElement('span');
  probe.style.cssText =
    'position:absolute;visibility:hidden;width:min-content;overflow-wrap:normal';
  probe.textContent = el.textContent;
  el.append(probe);
  // Flex siblings can take back some space when the label shrinks.
  // Remeasure once at the new size and leave room for subpixel rounding.
  for (let pass = 0; pass < 2; pass++) {
    const width = el.getBoundingClientRect().width;
    const required = probe.getBoundingClientRect().width;
    if (!width || required <= width) break;
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `max(var(--name-min, 1rem), ${(size * (width - 2)) / required}px)`;
  }
  probe.remove();
}

const dispose = new WeakMap<HTMLElement, () => void>();

export const vFitName: ObjectDirective<HTMLElement, string> = {
  mounted(el) {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(el));
    };
    // A fitted label may stay the same width when the viewport grows.
    // Conversely, other controls can resize it without a window resize.
    const observer = new ResizeObserver(schedule);
    observer.observe(el);
    window.addEventListener('resize', schedule);
    document.fonts?.addEventListener('loadingdone', schedule);
    dispose.set(el, () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      window.removeEventListener('resize', schedule);
      document.fonts?.removeEventListener('loadingdone', schedule);
    });
    fit(el);
  },
  updated(el, { value, oldValue }) {
    if (value !== oldValue) fit(el);
  },
  unmounted(el) {
    dispose.get(el)?.();
    dispose.delete(el);
  },
};
