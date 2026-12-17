import type { ObjectDirective } from 'vue';

// Measure the widest unbreakable part with the element's own font, tracking
// and text-transform. A phrase can wrap at spaces without shrinking to one line.
function fit(el: HTMLElement, compact = false) {
  el.style.removeProperty('font-size');
  el.style.removeProperty('word-break');
  if (!el.getClientRects().length) return;

  const probe = document.createElement('span');
  probe.style.cssText =
    'position:absolute;visibility:hidden;width:min-content;overflow-wrap:normal';
  probe.textContent = el.textContent;
  el.append(probe);
  // Flex siblings can take back some space as the label shrinks. In the
  // sticky header, try to fit the complete phrase before the two-line clamp.
  for (let pass = 0; pass < 3; pass++) {
    const width = el.getBoundingClientRect().width;
    const required = probe.getBoundingClientRect().width;
    if (!width) break;
    let scale = required > width ? (width - 2) / required : 1;
    if (compact && el.scrollHeight > el.clientHeight + 1) {
      scale = Math.min(scale, Math.sqrt(el.clientHeight / el.scrollHeight));
    }
    if (scale === 1) break;
    const size = parseFloat(getComputedStyle(el).fontSize);
    el.style.fontSize = `max(var(--name-min, 1rem), ${size * scale}px)`;
    if (parseFloat(getComputedStyle(el).fontSize) >= size) break;
  }
  // At the readable minimum, allow balanced lines even for a word without spaces.
  if (
    !compact &&
    !/\s/.test(probe.textContent?.trim() ?? '') &&
    probe.getBoundingClientRect().width > el.getBoundingClientRect().width
  ) {
    el.style.wordBreak = 'break-all';
  }
  probe.remove();
}

const dispose = new WeakMap<HTMLElement, () => void>();

export const vFitName: ObjectDirective<HTMLElement, string> = {
  mounted(el, { modifiers }) {
    let frame = 0;
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => fit(el, modifiers.compact));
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
    fit(el, modifiers.compact);
  },
  updated(el, { value, oldValue, modifiers }) {
    if (value !== oldValue) fit(el, modifiers.compact);
  },
  unmounted(el) {
    dispose.get(el)?.();
    dispose.delete(el);
  },
};
