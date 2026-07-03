import { describe, expect, it } from 'vitest';

/**
 * Smoke test for the web package — confirms vitest + happy-dom boot.
 *
 * Real component tests live under src/components/__tests__/,
 * src/stores/__tests__/, etc. (added in Phase D and E).
 */
describe('web test infra smoke', () => {
  it('happy-dom provides a working document', () => {
    const el = document.createElement('div');
    el.textContent = 'hello';
    expect(el.textContent).toBe('hello');
    expect(document.body).toBeInstanceOf(HTMLElement);
  });

  it('window.matchMedia polyfill returns a stub from setup.ts', () => {
    const stub = window.matchMedia('(min-width: 100px)');
    expect(stub.matches).toBe(false);
    expect(typeof stub.addEventListener).toBe('function');
  });

  it('--header-height polyfill returns 64px', () => {
    const div = document.createElement('div');
    document.body.appendChild(div);
    expect(getComputedStyle(div).getPropertyValue('--header-height')).toBe('64px');
    document.body.removeChild(div);
  });
});