import { describe, expect, it } from 'vitest';
import {
  ALLOWED_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  extFromMime,
  safeFilename,
} from '../routes/media.admin.js';

describe('api/routes/media.admin — safeFilename', () => {
  it('strips path separators (Windows-style backslash and Unix slash)', () => {
    expect(safeFilename('a\\b/c.txt')).toBe('a_b_c.txt');
  });

  it('replaces non-word characters with underscore (consecutive runs collapse to one)', () => {
    // `+` greedy quantifier: two `!` together become a single `_`
    expect(safeFilename('foo bar!!.txt')).toBe('foo_bar_.txt');
    expect(safeFilename('foo  bar.txt')).toBe('foo_bar.txt');
  });

  it('preserves word chars, dots, and dashes', () => {
    expect(safeFilename('logo_v-2.svg')).toBe('logo_v-2.svg');
  });

  it('caps output at 80 chars', () => {
    const long = 'a'.repeat(200) + '.png';
    const out = safeFilename(long);
    expect(out.length).toBeLessThanOrEqual(80);
  });

  it('handles empty string', () => {
    expect(safeFilename('')).toBe('');
  });

  it('collapses consecutive non-word runs to a single underscore', () => {
    // Cyrillic chars are non-word; greedy `+` collapses the whole run.
    const out = safeFilename('логотип.svg');
    expect(out).toBe('_.svg');
  });
});

describe('api/routes/media.admin — extFromMime', () => {
  it('returns .jpg for image/jpeg', () => {
    expect(extFromMime('image/jpeg')).toBe('.jpg');
  });

  it('returns .png for image/png', () => {
    expect(extFromMime('image/png')).toBe('.png');
  });

  it('returns .webp for image/webp', () => {
    expect(extFromMime('image/webp')).toBe('.webp');
  });

  it('returns .svg for image/svg+xml', () => {
    expect(extFromMime('image/svg+xml')).toBe('.svg');
  });

  it('returns empty string for unsupported mime', () => {
    expect(extFromMime('application/pdf')).toBe('');
    expect(extFromMime('text/plain')).toBe('');
  });

  it('returns empty string for empty mime', () => {
    expect(extFromMime('')).toBe('');
  });
});

describe('api/routes/media.admin — ALLOWED_MIME_TYPES', () => {
  it('contains the four supported image mimes', () => {
    expect(ALLOWED_MIME_TYPES.has('image/jpeg')).toBe(true);
    expect(ALLOWED_MIME_TYPES.has('image/png')).toBe(true);
    expect(ALLOWED_MIME_TYPES.has('image/webp')).toBe(true);
    expect(ALLOWED_MIME_TYPES.has('image/svg+xml')).toBe(true);
  });

  it('does not include pdf, gif, or video', () => {
    expect(ALLOWED_MIME_TYPES.has('application/pdf')).toBe(false);
    expect(ALLOWED_MIME_TYPES.has('image/gif')).toBe(false);
    expect(ALLOWED_MIME_TYPES.has('video/mp4')).toBe(false);
  });

  it('has exactly 4 entries (no accidental additions)', () => {
    expect(ALLOWED_MIME_TYPES.size).toBe(4);
  });
});

describe('api/routes/media.admin — MAX_UPLOAD_BYTES', () => {
  it('is 12 MiB', () => {
    expect(MAX_UPLOAD_BYTES).toBe(12 * 1024 * 1024);
  });
});
