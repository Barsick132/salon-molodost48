import { describe, it, expect } from 'vitest';
import {
  contrast,
  DEFAULT_PALETTES,
  paletteIssue,
  readableInk,
  resolvePalettes,
  UpdatePalettes,
} from '../palettes.js';

describe('Site palettes', () => {
  it.each([
    ['#1c131b', '#fffaf8'],
    ['#ffb2c4', '#26131e'],
    ['#757575', '#ffffff'],
    ['#767676', '#000000'],
  ])('keeps button text readable on %s, including midtones', (background, expected) => {
    expect(readableInk(background)).toBe(expected);
    expect(contrast(background, expected)).toBeGreaterThanOrEqual(4.5);
  });

  it('accepts both defaults and returns isolated objects', () => {
    const palettes = resolvePalettes({});
    expect(UpdatePalettes.parse({ palettes }).palettes).toEqual(DEFAULT_PALETTES);
    palettes.dark.footer = '#123123';
    expect(resolvePalettes({}).dark.footer).not.toBe(palettes.dark.footer);
  });

  it.each([
    ['#abc', '#aabbcc'],
    ['#abcd', '#aabbcc'],
    ['#FFC044', '#FFC044'],
    ['#12345688', '#123456'],
    ['#ghh', DEFAULT_PALETTES.light.accent],
  ])('keeps the old accent %s on the light theme only', (accentColor, expected) => {
    const palettes = resolvePalettes({ accentColor });
    expect(palettes.light.accent).toEqual(expected);
    expect(palettes.dark).toEqual(DEFAULT_PALETTES.dark);
  });

  it('does not replace a saved palette with the legacy accent', () => {
    const palettes = resolvePalettes({});
    palettes.light.accent = '#008899';
    expect(resolvePalettes({ palettes, accentColor: '#012345' })).toEqual(palettes);
  });

  it.each(['background', 'surface'] as const)('rejects illegible text on %s', (key) => {
    const palettes = resolvePalettes({});
    palettes.dark[key] = palettes.dark.text;
    expect(paletteIssue(palettes.dark)).toContain('контраст');
    expect(UpdatePalettes.safeParse({ palettes }).success).toBe(false);
  });

  it.each(['#1122', '#fff', '#ff000033', '', '#ff3333;', 'white', 'var(--bg)'])(
    'rejects unsupported colour %s in new edits',
    (accent) => {
      const palettes = resolvePalettes({});
      palettes.light.accent = accent;
      expect(paletteIssue(palettes.light)).toContain('#RRGGBB');
      expect(UpdatePalettes.safeParse({ palettes }).success).toBe(false);
    },
  );
});
