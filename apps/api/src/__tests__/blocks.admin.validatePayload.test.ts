import { describe, expect, it } from 'vitest';
import { validatePayload } from '../routes/blocks.admin.js';

describe('api/routes/blocks.admin — validatePayload', () => {
  describe('happy paths', () => {
    it('accepts a hero payload with defaults', () => {
      const r = validatePayload('hero', {});
      expect(r.ok).toBe(true);
    });

    it('accepts a stats payload with 1..8 items', () => {
      const r = validatePayload('stats', { items: [{ value: '1', label: 'l' }] });
      expect(r.ok).toBe(true);
    });

    it('accepts an advantages payload', () => {
      const r = validatePayload('advantages', {
        items: [{ title: 't', description: 'd' }],
      });
      expect(r.ok).toBe(true);
    });

    it('accepts a cta-strip payload with just a title', () => {
      const r = validatePayload('cta-strip', { title: 'Готовы записаться?' });
      expect(r.ok).toBe(true);
    });

    it('returns the parsed (default-filled) payload on success', () => {
      const r = validatePayload('hero', {});
      expect(r.ok).toBe(true);
      if (r.ok) {
        expect(r.payload).toMatchObject({ eyebrow: '', showScrollCue: true });
      }
    });
  });

  describe('sad paths', () => {
    it('rejects stats payload with empty items array', () => {
      const r = validatePayload('stats', { items: [] });
      expect(r.ok).toBe(false);
    });

    it('rejects stats payload with more than 8 items', () => {
      const r = validatePayload('stats', {
        items: Array.from({ length: 9 }, () => ({ value: '1', label: 'l' })),
      });
      expect(r.ok).toBe(false);
    });

    it('rejects stats item with over-long value', () => {
      const r = validatePayload('stats', { items: [{ value: 'x'.repeat(21), label: 'l' }] });
      expect(r.ok).toBe(false);
    });

    it('rejects advantages with empty items array', () => {
      const r = validatePayload('advantages', { items: [] });
      expect(r.ok).toBe(false);
    });

    it('rejects advantages with over-long description', () => {
      const r = validatePayload('advantages', {
        items: [{ title: 't', description: 'x'.repeat(401) }],
      });
      expect(r.ok).toBe(false);
    });

    it('accepts cta-strip without title (the editor form enforces required UX; schema only enforces length)', () => {
      const r = validatePayload('cta-strip', { title: '' });
      expect(r.ok).toBe(true);
    });

    it('rejects cta-strip with over-long title', () => {
      const r = validatePayload('cta-strip', { title: 'x'.repeat(201) });
      expect(r.ok).toBe(false);
    });

    it('rejects hero with over-long eyebrow', () => {
      const r = validatePayload('hero', { eyebrow: 'x'.repeat(81) });
      expect(r.ok).toBe(false);
    });

    it('rejects hero with invalid textAlign enum value', () => {
      const r = validatePayload('hero', { textAlign: 'middle' });
      expect(r.ok).toBe(false);
    });
  });

  describe('error formatting', () => {
    it('joins multiple issues with semicolons and includes the path', () => {
      const r = validatePayload('stats', {
        items: [{ value: 'x'.repeat(21), label: 'x'.repeat(121) }],
      });
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.error).toContain('items.0.value:');
        expect(r.error).toContain('items.0.label:');
      }
    });
  });
});
