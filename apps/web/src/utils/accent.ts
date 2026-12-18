import { contrast, readableInk, resolvePalettes, type ThemePalette } from '@molodost/shared';

function mix(a: string, b: string, amount: number) {
  const pair = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  return (
    '#' +
    [1, 3, 5]
      .map((at) =>
        Math.round(pair(a, at) * (1 - amount) + pair(b, at) * amount)
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  );
}

// Preserve the chosen colour where possible. Shift secondary text and links
// towards the validated body colour only as much as needed for legibility.
function readable(preferred: string, fallback: string, backgrounds: string[]) {
  for (let step = 0; step < 10; step++) {
    const candidate = mix(preferred, fallback, step / 10);
    if (backgrounds.every((bg) => contrast(candidate, bg) >= 4.5)) return candidate;
  }
  return fallback;
}

function tokens(p: ThemePalette) {
  const { background, surface, text, accent, footer } = p;
  const onAccent = readableInk(accent);
  const onFooter = readableInk(footer);
  const hover = mix(
    accent,
    contrast(accent, '#ffffff') > contrast(accent, '#000000') ? '#000000' : '#ffffff',
    0.12,
  );
  const tint = (amount: number) => {
    const value = mix(background, accent, amount);
    return contrast(text, value) >= 4.5 ? value : surface;
  };
  const subtle = tint(0.05);
  const strong = tint(0.11);
  const hero = tint(0.13);
  const backgrounds = [background, surface, subtle, strong, hero];
  const link = readable(accent, text, backgrounds);
  // Status labels also sit on user-selected backgrounds, including in admin dialogs.
  const darkSurface = contrast(surface, '#ffffff') > contrast(surface, '#000000');
  const danger = readable(darkSurface ? '#ff9caa' : '#b11834', text, backgrounds);
  return {
    '--color-bg': background,
    '--color-surface-1': surface,
    '--color-surface-2': subtle,
    '--color-surface-3': strong,
    '--color-text-primary': text,
    '--color-text-secondary': readable(mix(text, background, 0.18), text, backgrounds),
    '--color-text-muted': readable(mix(text, background, 0.32), text, backgrounds),
    '--color-link': link,
    '--color-success': readable(darkSurface ? '#87dfb4' : '#126540', text, backgrounds),
    '--color-warning': readable(darkSurface ? '#ffce84' : '#8e470c', text, backgrounds),
    '--color-danger': danger,
    '--on-danger': readableInk(danger),
    '--color-border': mix(surface, text, 0.18),
    '--color-border-strong': mix(surface, text, 0.55),
    '--color-accent': accent,
    '--on-accent': onAccent,
    '--color-accent-hover': contrast(hover, onAccent) >= 4.5 ? hover : accent,
    '--color-accent-glow': mix(background, link, 0.1),
    '--color-footer': footer,
    '--on-footer': onFooter,
    '--color-footer-muted': readable(mix(onFooter, footer, 0.2), onFooter, [footer]),
    '--color-hero': hero,
    '--color-hero-title': readable(mix(text, accent, 0.35), text, [hero]),
  };
}

// The Worker and the Vue app use the same rules. Keep the system option in
// CSS so an OS change also takes effect while the app is still loading.
export function paletteStyles(settings: { palettes?: unknown; accentColor?: string }) {
  const palettes = resolvePalettes(settings);
  const declarations = (p: ThemePalette) =>
    Object.entries(tokens(p))
      .map(([key, value]) => key + ':' + value)
      .join(';');
  const light = 'color-scheme:light;' + declarations(palettes.light);
  const dark = 'color-scheme:dark;' + declarations(palettes.dark);
  return [
    ':root[data-theme]{background:var(--color-bg)}',
    ':root[data-theme="light"],:root[data-theme="system"]{' + light + '}',
    ':root[data-theme="dark"]{' + dark + '}',
    '@media(prefers-color-scheme:dark){:root[data-theme="system"]{' + dark + '}}',
  ].join('');
}
