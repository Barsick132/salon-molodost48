import { z } from 'zod';
import { DEFAULT_ACCENT_COLOR } from './constants.js';

const hex = /^#[0-9a-f]{6}$/i;
const color = z.string().regex(hex);
const Palette = z
  .object({
    background: color,
    surface: color,
    text: color,
    accent: color,
    footer: color,
  })
  .strict();

export type ThemePalette = z.infer<typeof Palette>;
export type ThemeMode = 'light' | 'dark';
export type ThemePalettes = Record<ThemeMode, ThemePalette>;

export const DEFAULT_PALETTES: ThemePalettes = {
  light: {
    background: '#fffdfc',
    surface: '#fbf1f2',
    text: '#351926',
    accent: DEFAULT_ACCENT_COLOR,
    footer: '#351926',
  },
  dark: {
    background: '#1c131b',
    surface: '#30202a',
    text: '#fff1ed',
    accent: '#ffb2c4',
    footer: '#120c11',
  },
};

function luminance(value: string) {
  function linear(at: number) {
    const c = parseInt(value.slice(at, at + 2), 16) / 255;
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  }
  return 0.2126 * linear(1) + 0.7152 * linear(3) + 0.0722 * linear(5);
}

export function contrast(a: string, b: string) {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

// Use the salon's ink or porcelain when possible. For mid-tone colours
// the maximum-contrast black/white pair keeps button labels readable.
export function readableInk(background: string): string {
  const white = contrast(background, '#ffffff') > contrast(background, '#000000');
  const ink = white ? '#fffaf8' : '#26131e';
  return contrast(background, ink) >= 4.5 ? ink : white ? '#ffffff' : '#000000';
}

export function paletteIssue(p: ThemePalette): string | null {
  if (!Palette.safeParse(p).success) return 'Укажите все цвета в формате #RRGGBB.';
  if (contrast(p.text, p.background) < 4.5)
    return 'Текст сливается с фоном страницы. Нужен контраст не ниже 4,5 к 1.';
  if (contrast(p.text, p.surface) < 4.5)
    return 'Текст сливается с фоном блоков. Нужен контраст не ниже 4,5 к 1.';
  return null;
}

const ValidPalette = Palette.refine((p) => !paletteIssue(p));
export const ThemePalettesDto = z.object({ light: ValidPalette, dark: ValidPalette }).strict();
export const UpdatePalettes = z.object({ palettes: ThemePalettesDto }).strict();

// Settings written before palettes had one optional HEX accent, including
// shorthand and alpha. Only opaque RGB values may reach inline CSS.
export function resolvePalettes(settings: {
  palettes?: unknown;
  accentColor?: string;
}): ThemePalettes {
  const parsed = ThemePalettesDto.safeParse(settings.palettes);
  if (parsed.success) return parsed.data;
  const original = settings.accentColor ?? '';
  const accent = /^#[0-9a-f]{3,4}$/i.test(original)
    ? '#' + original.slice(1, 4).replace(/./g, '$&$&')
    : /^#[0-9a-f]{6}([0-9a-f]{2})?$/i.test(original)
      ? original.slice(0, 7)
      : DEFAULT_ACCENT_COLOR;
  return { light: { ...DEFAULT_PALETTES.light, accent }, dark: { ...DEFAULT_PALETTES.dark } };
}
