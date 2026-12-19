import { describe, expect, it } from 'vitest';
import {
  AdvantagesBlock,
  BlockMeta,
  BlockPayloadByType,
  BlockType,
  CreateBlock,
  CtaStripBlock,
  HeroBlock,
  heroTitle,
  ReorderBlocks,
  StatsBlock,
  UpdateBlock,
} from '../blocks.js';

describe('shared/blocks — BlockType', () => {
  it('accepts the four valid types', () => {
    for (const t of ['hero', 'stats', 'advantages', 'cta-strip'] as const) {
      expect(BlockType.parse(t)).toBe(t);
    }
  });

  it('rejects unknown block types', () => {
    expect(() => BlockType.parse('banner')).toThrow();
    expect(() => BlockType.parse('cta_strip')).toThrow();
    expect(() => BlockType.parse('')).toThrow();
  });
});

describe('shared/blocks — HeroBlock', () => {
  it('fills defaults for an empty payload', () => {
    const r = HeroBlock.parse({});
    expect(r).toEqual({
      eyebrow: '',
      titleBefore: '',
      titleAccent: '',
      title: 'Молодость',
      lead: '',
      secondaryCtaLabel: '',
      secondaryCtaHref: '',
      imageUrl: '',
      textAlign: 'center',
      textAlignHorizontal: 'center',
      showScrollCue: true,
      showOverlay: true,
    });
  });

  it('combines old headings and preserves the spelling of single titles', () => {
    const title = (data: Partial<HeroBlock>) => heroTitle(HeroBlock.parse(data), 'Название салона');
    expect(title({ titleBefore: ' Салон ', titleAccent: ' красоты ', title: 'old' })).toBe(
      'Салон красоты',
    );
    expect(title({ titleAccent: 'Уход' })).toBe('Уход');
    expect(title({ titleBefore: 'молодость' })).toBe('Молодость');
    expect(title({ title: 'молодость' })).toBe('молодость');
    expect(title({ title: 'А'.repeat(300) })).toBe('А'.repeat(300));
  });

  it('falls back to the brand or its default when the heading is cleared', () => {
    const empty = HeroBlock.parse({ title: '  ' });
    expect(heroTitle(empty, 'Название салона')).toBe('Название салона');
    expect(heroTitle(empty, '')).toBe('Молодость');
  });

  it('keeps the full payload when provided', () => {
    const r = HeroBlock.parse({
      eyebrow: 'Липецк',
      titleBefore: 'A',
      titleAccent: 'B',
      title: 'legacy',
      lead: 'lead',
      secondaryCtaLabel: 'X',
      secondaryCtaHref: '/x',
      imageUrl: '/i.jpg',
      textAlign: 'top',
      textAlignHorizontal: 'left',
      showScrollCue: false,
      showOverlay: false,
    });
    expect(r.textAlign).toBe('top');
    expect(r.showScrollCue).toBe(false);
  });

  it('keeps up to four additional photos in order and accepts old single covers', () => {
    const imageUrl = '/images/cover.webp';
    const slides = ['/media/3.png', '/media/1.png', '/media/4.png', '/media/2.png'];
    expect(HeroBlock.parse({ imageUrl }).slides).toBeUndefined();
    expect(HeroBlock.parse({ imageUrl, slides }).slides).toEqual(slides);
    expect(HeroBlock.parse({ imageUrl, slides: [] }).slides).toEqual([]);
    for (const invalid of [[...slides, '/media/5.png'], ['   '], ['x'.repeat(1001)], [42]]) {
      expect(HeroBlock.safeParse({ imageUrl, slides: invalid }).success).toBe(false);
    }
  });

  it('rejects out-of-range textAlign', () => {
    expect(() => HeroBlock.parse({ textAlign: 'middle' })).toThrow();
    expect(() => HeroBlock.parse({ textAlignHorizontal: 'centerish' })).toThrow();
  });

  it('rejects too-long strings', () => {
    expect(() => HeroBlock.parse({ eyebrow: 'x'.repeat(81) })).toThrow();
    expect(() => HeroBlock.parse({ titleBefore: 'x'.repeat(121) })).toThrow();
    expect(() => HeroBlock.parse({ lead: 'x'.repeat(501) })).toThrow();
    expect(() => HeroBlock.parse({ secondaryCtaLabel: 'x'.repeat(41) })).toThrow();
    expect(() => HeroBlock.parse({ secondaryCtaHref: 'x'.repeat(501) })).toThrow();
    expect(() => HeroBlock.parse({ imageUrl: 'x'.repeat(1001) })).toThrow();
  });

  it('accepts boundary-length strings', () => {
    const r = HeroBlock.parse({
      eyebrow: 'x'.repeat(80),
      titleBefore: 'x'.repeat(120),
      lead: 'x'.repeat(500),
      secondaryCtaLabel: 'x'.repeat(40),
      secondaryCtaHref: 'x'.repeat(500),
      imageUrl: 'x'.repeat(1000),
    });
    expect(r.eyebrow.length).toBe(80);
  });
});

describe('shared/blocks — StatsBlock', () => {
  it('requires at least 1 item and ≤ 8', () => {
    expect(() => StatsBlock.parse({ items: [] })).toThrow();
    expect(() =>
      StatsBlock.parse({
        items: Array.from({ length: 9 }, (_, i) => ({ value: `${i}`, label: `l${i}` })),
      }),
    ).toThrow();
  });

  it('accepts 1..8 items', () => {
    for (const n of [1, 4, 8]) {
      const items = Array.from({ length: n }, (_, i) => ({ value: `${i}`, label: `l${i}` }));
      expect(StatsBlock.parse({ items }).items.length).toBe(n);
    }
  });

  it('rejects items longer than the value/label caps', () => {
    expect(() => StatsBlock.parse({ items: [{ value: 'x'.repeat(21), label: 'ok' }] })).toThrow();
    expect(() => StatsBlock.parse({ items: [{ value: 'ok', label: 'x'.repeat(121) }] })).toThrow();
  });
});

describe('shared/blocks — AdvantagesBlock', () => {
  it('applies empty-string default for icon', () => {
    const r = AdvantagesBlock.parse({ items: [{ title: 't', description: 'd' }] });
    expect(r.items[0]?.icon).toBe('');
  });

  it('rejects too-long title and description', () => {
    // Note: Zod schema accepts empty strings here; the editor form
    // is responsible for surfacing "required" UX. We only enforce
    // length caps at the schema boundary.
    expect(() =>
      AdvantagesBlock.parse({ items: [{ title: 'x'.repeat(121), description: 'd' }] }),
    ).toThrow();
    expect(() =>
      AdvantagesBlock.parse({ items: [{ title: 't', description: 'x'.repeat(401) }] }),
    ).toThrow();
  });

  it('caps items at 1..8', () => {
    expect(() => AdvantagesBlock.parse({ items: [] })).toThrow();
    expect(() =>
      AdvantagesBlock.parse({
        items: Array.from({ length: 9 }, () => ({ title: 't', description: 'd' })),
      }),
    ).toThrow();
  });
});

describe('shared/blocks — CtaStripBlock', () => {
  it('rejects too-long title', () => {
    expect(() => CtaStripBlock.parse({ title: 'x'.repeat(201) })).toThrow();
  });

  it('fills eyebrow and lead defaults', () => {
    const r = CtaStripBlock.parse({ title: 'Готовы записаться?' });
    expect(r.eyebrow).toBe('');
    expect(r.lead).toBe('');
  });

  it('rejects too-long title/lead', () => {
    expect(() => CtaStripBlock.parse({ title: 'x'.repeat(201) })).toThrow();
    expect(() => CtaStripBlock.parse({ title: 't', lead: 'x'.repeat(401) })).toThrow();
    expect(() => CtaStripBlock.parse({ title: 't', eyebrow: 'x'.repeat(81) })).toThrow();
  });
});

describe('shared/blocks — BlockPayloadByType', () => {
  it('accepts the per-block animation switch and preserves absent legacy values', () => {
    const samples = {
      hero: {},
      stats: { items: [{ value: '12', label: 'лет' }] },
      advantages: { items: [{ title: 'Забота', description: 'Описание' }] },
      'cta-strip': { title: 'Записаться' },
      catalogue: {},
      gallery: {},
      promotions: {},
      products: {},
      faq: { items: [{ question: 'Как записаться?', answer: 'По телефону.' }] },
    };
    for (const type of BlockType.options) {
      const schema = BlockPayloadByType[type];
      const payload = samples[type];
      expect(schema.parse(payload).motion).toBeUndefined();
      for (const motion of [true, false]) {
        expect(schema.parse({ ...payload, motion }).motion).toBe(motion);
      }
      expect(schema.safeParse({ ...payload, motion: 'false' }).success).toBe(false);
    }
  });

  it('is keyed by every BlockType and parses each payload', () => {
    expect(BlockPayloadByType.hero.parse({})).toBeDefined();
    expect(BlockPayloadByType.stats.parse({ items: [{ value: '1', label: 'x' }] })).toBeDefined();
    expect(
      BlockPayloadByType.advantages.parse({ items: [{ title: 't', description: 'd' }] }),
    ).toBeDefined();
    expect(BlockPayloadByType['cta-strip'].parse({ title: 't' })).toBeDefined();
  });
});

describe('shared/blocks — BlockMeta / CreateBlock / UpdateBlock / ReorderBlocks', () => {
  it('BlockMeta accepts a valid type with defaults', () => {
    const r = BlockMeta.parse({ type: 'hero' });
    expect(r.enabled).toBe(true);
    expect(r.order).toBe(0);
  });

  it('BlockMeta rejects unknown type', () => {
    expect(() => BlockMeta.parse({ type: 'banner' })).toThrow();
  });

  it('BlockMeta rejects negative order', () => {
    expect(() => BlockMeta.parse({ type: 'hero', order: -1 })).toThrow();
  });

  it('CreateBlock accepts an empty payload', () => {
    // Note: payload is `z.unknown()` so it's structurally required but
    // accepts anything. Per-type validation happens in the route's
    // validatePayload() helper, not here.
    const r = CreateBlock.parse({ type: 'hero', payload: {} });
    expect(r.payload).toEqual({});
  });

  it('UpdateBlock allows partial updates with no payload', () => {
    expect(UpdateBlock.parse({}).payload).toBeUndefined();
    expect(UpdateBlock.parse({ enabled: false }).payload).toBeUndefined();
    expect(UpdateBlock.parse({ enabled: false, payload: { anything: 1 } }).payload).toEqual({
      anything: 1,
    });
  });

  it('ReorderBlocks requires non-empty orderedIds array', () => {
    expect(() => ReorderBlocks.parse({ orderedIds: [] })).toThrow();
    expect(ReorderBlocks.parse({ orderedIds: ['a', 'b'] }).orderedIds).toEqual(['a', 'b']);
  });
});
