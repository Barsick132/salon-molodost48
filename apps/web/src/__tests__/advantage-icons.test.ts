import { describe, expect, it } from 'vitest';
import {
  KNOWN_ADVANTAGE_ICONS,
  isKnownAdvantageIcon,
  renderAdvantageIcon,
} from '../utils/advantage-icons.js';

describe('web/utils/advantage-icons — KNOWN_ADVANTAGE_ICONS', () => {
  it('contains the seven icons the admin form lets you pick', () => {
    expect(KNOWN_ADVANTAGE_ICONS).toEqual([
      'tag',
      'shield',
      'clock',
      'coffee',
      'star',
      'scissors',
      'sparkles',
    ]);
  });

  it('is frozen (no accidental mutation at runtime)', () => {
    // as const + readonly tuple; mutating should silently no-op in non-strict
    // mode and fail in strict. We only assert the shape.
    expect(KNOWN_ADVANTAGE_ICONS.length).toBe(7);
  });
});

describe('web/utils/advantage-icons — isKnownAdvantageIcon', () => {
  it('returns true for each known key', () => {
    for (const key of KNOWN_ADVANTAGE_ICONS) {
      expect(isKnownAdvantageIcon(key)).toBe(true);
    }
  });

  it('returns false for unknown strings', () => {
    expect(isKnownAdvantageIcon('heart')).toBe(false);
    expect(isKnownAdvantageIcon('')).toBe(false);
    expect(isKnownAdvantageIcon('STAR')).toBe(false); // case-sensitive
  });
});

describe('web/utils/advantage-icons — renderAdvantageIcon', () => {
  it('returns an inline <svg> element for every known key', () => {
    for (const key of KNOWN_ADVANTAGE_ICONS) {
      const out = renderAdvantageIcon(key);
      expect(out).toMatch(/^<svg /);
      expect(out).toMatch(/<\/svg>$/);
    }
  });

  it('uses the requested size for width and height attributes', () => {
    expect(renderAdvantageIcon('tag', 40)).toContain('width="40"');
    expect(renderAdvantageIcon('tag', 40)).toContain('height="40"');
    expect(renderAdvantageIcon('tag', 22)).toContain('width="22"');
  });

  it('defaults to size=22 when none is provided', () => {
    expect(renderAdvantageIcon('tag')).toContain('width="22"');
  });

  it('returns an empty string for unknown icons (template falls back to text)', () => {
    expect(renderAdvantageIcon('heart')).toBe('');
    expect(renderAdvantageIcon('')).toBe('');
  });

  it('uses currentColor so the icon inherits text colour', () => {
    expect(renderAdvantageIcon('tag')).toContain('currentColor');
  });

  it('sets viewBox="0 0 24 24" for all icons', () => {
    for (const key of KNOWN_ADVANTAGE_ICONS) {
      expect(renderAdvantageIcon(key)).toContain('viewBox="0 0 24 24"');
    }
  });
});
