/**
 * Vitest setup — runs before every test in this package.
 *
 * - Polyfills ResizeObserver / matchMedia / IntersectionObserver
 *   which jsdom/happy-dom don't ship by default but Vue components
 *   (and some libraries we use) rely on.
 * - Provides a stub for window.matchMedia so any media-query
 *   reactive code in components doesn't blow up.
 */
import { vi } from 'vitest';

// happy-dom doesn't ship these — Vue Router / v-motion / etc. touch them.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
(globalThis as unknown as { ResizeObserver: typeof ResizeObserverStub }).ResizeObserver =
  ResizeObserverStub as unknown as typeof ResizeObserver;

class IntersectionObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
  takeRecords() {
    return [];
  }
  root = null;
  rootMargin = '';
  thresholds = [];
}
(
  globalThis as unknown as { IntersectionObserver: typeof IntersectionObserverStub }
).IntersectionObserver = IntersectionObserverStub as unknown as typeof IntersectionObserver;

// matchMedia — used by several responsive components.
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  })),
});

// CSS variables — read by components for header offset, accent, etc.
// jsdom doesn't expose getComputedStyle for custom properties by default.
const originalGetComputedStyle = window.getComputedStyle;
window.getComputedStyle = ((elt: Element, pseudoElt?: string | null) => {
  const styles = originalGetComputedStyle(elt, pseudoElt ?? undefined);
  // Stub --header-height since jsdom returns empty for CSS custom props.
  if (styles.getPropertyValue('--header-height') === '') {
    Object.defineProperty(styles, 'getPropertyValue', {
      value: (prop: string) =>
        prop === '--header-height' ? '64px' : styles[prop as keyof CSSStyleDeclaration],
    });
  }
  return styles;
}) as typeof window.getComputedStyle; // touched again
// touch again Fri Jul  3 00:27:42 UTC 2026
