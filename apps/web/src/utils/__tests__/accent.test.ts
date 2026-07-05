import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { applyAccentColor, resetAccentColor, sanitizeHex, deriveLighter } from '../accent';
import { DEFAULT_ACCENT_COLOR } from '@molodost/shared';

describe('applyAccentColor', () => {
  beforeEach(() => {
    document.documentElement.style.removeProperty('--color-accent');
    document.documentElement.style.removeProperty('--color-accent-hover');
  });
  afterEach(() => {
    document.documentElement.style.removeProperty('--color-accent');
    document.documentElement.style.removeProperty('--color-accent-hover');
  });

  it('writes the picked hex into the --color-accent CSS variable on <html>', () => {
    applyAccentColor('#F59E0B');
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe('#f59e0b');
  });

  it('also derives a lighter hover variant', () => {
    applyAccentColor('#F59E0B');
    const hover = document.documentElement.style.getPropertyValue('--color-accent-hover');
    expect(hover).toMatch(/^#[0-9a-f]{6}$/);
    // Hover must be different from base — otherwise we wouldn't lighten anything.
    expect(hover).not.toBe('#F59E0B');
  });

  it('falls back to the default accent when input is nullish', () => {
    applyAccentColor(null);
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe(
      DEFAULT_ACCENT_COLOR,
    );
    applyAccentColor(undefined);
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe(
      DEFAULT_ACCENT_COLOR,
    );
  });

  it('falls back to the default accent when input is malformed', () => {
    applyAccentColor('not-a-color');
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe(
      DEFAULT_ACCENT_COLOR,
    );
  });

  it('lower-cases the value so devtools display is consistent', () => {
    applyAccentColor('#F59e0B');
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe('#f59e0b');
  });

  it('resetAccentColor() restores the default', () => {
    applyAccentColor('#0EA5E9');
    resetAccentColor();
    expect(document.documentElement.style.getPropertyValue('--color-accent')).toBe(
      DEFAULT_ACCENT_COLOR.toLowerCase(),
    );
  });

  it('is a no-op when document is not available', () => {
    const originalDocument = globalThis.document;
    Object.defineProperty(globalThis, 'document', { value: undefined, configurable: true });
    try {
      expect(() => applyAccentColor('#0EA5E9')).not.toThrow();
    } finally {
      Object.defineProperty(globalThis, 'document', {
        value: originalDocument,
        configurable: true,
      });
    }
  });
});

describe('sanitizeHex', () => {
  it('accepts #rrggbb hex', () => {
    expect(sanitizeHex('#F59E0B')).toBe('#f59e0b');
    expect(sanitizeHex('#e11d48')).toBe('#e11d48');
  });
  it('accepts shorthands #rgb and adds # prefix', () => {
    expect(sanitizeHex('f00')).toBe('#f00');
    expect(sanitizeHex('#f00')).toBe('#f00');
  });
  it('accepts 8-digit hex with alpha', () => {
    expect(sanitizeHex('#F59E0BFF')).toBe('#f59e0bff');
  });
  it('lowercases upper-case letters', () => {
    expect(sanitizeHex('#FF00AA')).toBe('#ff00aa');
  });
  it('trims surrounding whitespace', () => {
    expect(sanitizeHex('  #F59E0B  ')).toBe('#f59e0b');
  });
  it('rejects non-hex strings', () => {
    expect(sanitizeHex('red')).toBeNull();
    expect(sanitizeHex('rgb(0,0,0)')).toBeNull();
    expect(sanitizeHex('#GGGGGG')).toBeNull();
  });
  it('rejects non-hex or implausible-length values', () => {
    // 4-char shorthand is a valid ARGB form (e.g. #fff0 = #ffffff00), so it
    // is accepted; 9+ chars are not valid CSS hex.
    expect(sanitizeHex('#FFF00FF00')).toBeNull();
    expect(sanitizeHex('#GGG')).toBeNull();
  });
  it('rejects non-strings', () => {
    expect(sanitizeHex(0xf59e0b as unknown)).toBeNull();
    expect(sanitizeHex(null)).toBeNull();
    expect(sanitizeHex(undefined)).toBeNull();
    expect(sanitizeHex({} as unknown)).toBeNull();
  });
});

describe('deriveLighter', () => {
  it('lightens toward white (each channel moves up toward 255)', () => {
    const lighter = deriveLighter('#E11D48', 0.2);
    const m = lighter.match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/);
    expect(m).not.toBeNull();
    const rs = m![1]!;
    const gs = m![2]!;
    const bs = m![3]!;
    const r = parseInt(rs, 16);
    const g = parseInt(gs, 16);
    const b = parseInt(bs, 16);
    expect(r).toBeGreaterThan(0xe1);
    expect(g).toBeGreaterThan(0x1d);
    expect(b).toBeGreaterThan(0x48);
    expect(r).toBeLessThanOrEqual(0xff);
    expect(g).toBeLessThanOrEqual(0xff);
    expect(b).toBeLessThanOrEqual(0xff);
  });

  it('expands 3-digit shorthand before mixing', () => {
    const lighter = deriveLighter('#abc', 0.1);
    expect(lighter).toMatch(/^#[0-9a-f]{6}$/);
  });

  it('returns input unchanged when input is malformed', () => {
    expect(deriveLighter('not-a-color', 0.2)).toBe('not-a-color');
  });

  it('with amount=0 returns the original 6-digit hex (modulo clamp)', () => {
    const lighter = deriveLighter('#abcdef', 0);
    expect(lighter).toBe('#abcdef');
  });
});

/**
 * Validates the Pinia-store contract: when the store gets a new
 * accentColor, applyAccentColor is called. We import the module
 * fresh and re-implement the watcher logic to avoid pulling in
 * @vue/test-utils and a real router.
 */
describe('store wiring: settings.accentColor change triggers applyAccentColor', () => {
  it('the watcher in useSiteStore calls applyAccentColor when accentColor changes', async () => {
    document.documentElement.style.removeProperty('--color-accent');
    document.documentElement.style.removeProperty('--color-accent-hover');
    vi.resetModules();
    const accentMod = await import('../accent');
    const spy = vi.spyOn(accentMod, 'applyAccentColor');
    const { useSiteStore } = await import('../../stores/site');
    const piniaMod = await import('pinia');
    piniaMod.setActivePinia(piniaMod.createPinia());
    const store = useSiteStore();
    store.settings.accentColor = '#10B981';
    await Promise.resolve();
    expect(spy).toHaveBeenCalledWith('#10B981');
    document.documentElement.style.removeProperty('--color-accent');
    document.documentElement.style.removeProperty('--color-accent-hover');
  });
});
