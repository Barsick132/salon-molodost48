import { describe, it, expect } from 'vitest';
import { contrast, DEFAULT_PALETTES, resolvePalettes } from '@molodost/shared';
import { paletteStyles } from '../accent';

describe('First-paint palette CSS', () => {
  it('honours the OS setting for the system option only', () => {
    const css = paletteStyles({});
    const [base, media] = css.split('@media(prefers-color-scheme:dark)');
    expect(base).toContain(
      ':root[data-theme="light"],:root[data-theme="system"]{color-scheme:light;',
    );
    expect(base).toContain(':root[data-theme="dark"]{color-scheme:dark;');
    expect(media).toContain(':root[data-theme="system"]{color-scheme:dark;');
    expect(media).not.toMatch(/data-theme="(light|dark)"/);
  });

  it('ignores untrusted values in either the old accent or the new palette', () => {
    const bad = '</style><img src=x>';
    const css = paletteStyles({
      palettes: { ...DEFAULT_PALETTES, dark: { ...DEFAULT_PALETTES.dark, text: bad } },
      accentColor: bad,
    });
    expect(css).not.toContain('<');
    expect(css).toEqual(paletteStyles({}));
  });

  it('emits independent light and dark colours for all five editable fields', () => {
    const palettes = resolvePalettes({});
    palettes.dark = {
      background: '#051612',
      surface: '#112823',
      text: '#fafefa',
      accent: '#91ed9a',
      footer: '#091824',
    };
    const styles = paletteStyles({ palettes });
    for (const value of Object.values(palettes.dark)) expect(styles).toContain(value);
    expect(styles).toContain(DEFAULT_PALETTES.light.accent);
  });

  for (const mode of ['light', 'dark'] as const) {
    it.each(['#ffffff', '#000000', '#ffbcdd', '#827273', '#443344'])(
      mode + ' theme derives readable text, links, buttons and hover colours for %s',
      (accent) => {
        const palettes = resolvePalettes({});
        palettes[mode].accent = accent;
        const css = paletteStyles({ palettes })
          .split('color-scheme:' + mode + ';')[1]!
          .split('}')[0]!;
        const tokens = Object.fromEntries(
          css.split(';').map((declaration) => declaration.split(':')),
        );
        expect(tokens['--color-accent']).toEqual(accent);
        for (const bg of [
          '--color-bg',
          '--color-surface-1',
          '--color-surface-2',
          '--color-surface-3',
        ]) {
          for (const token of [
            '--color-text-primary',
            '--color-text-secondary',
            '--color-text-muted',
            '--color-link',
            '--color-success',
            '--color-warning',
            '--color-danger',
          ])
            expect(contrast(tokens[bg], tokens[token])).toBeGreaterThanOrEqual(4.5);
        }
        for (const [bg, ink] of [
          ['--color-accent', '--on-accent'],
          ['--color-danger', '--on-danger'],
          ['--color-accent-hover', '--on-accent'],
          ['--color-footer', '--color-footer-muted'],
          ['--color-footer', '--on-footer'],
          ['--color-hero', '--color-hero-title'],
        ] as const)
          expect(contrast(tokens[bg], tokens[ink])).toBeGreaterThanOrEqual(4.5);
      },
    );
  }
});
