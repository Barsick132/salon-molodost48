import { describe, expect, it } from 'vitest';
import { GalleryBlock, GalleryOptions, WorkDetails, type Work } from '@molodost/shared';
import { chooseWorks } from '../../utils/gallery';
import { mediaRange, publicGallery } from '../../../sites/gallery';
import { defaultBlocks, ensureModuleSlots, blocksRoute } from '../../../sites/content';

const item = (n: number, published = true): Work => ({
  ...WorkDetails.parse({ published, title: 'Название', description: 'Подпись' }),
  id: 'ac48030a-5d53-4c73-9c42-8a2ef315cf0' + n,
  thumbnail: false,
  mime: n === 2 ? 'video/mp4' : 'image/webp',
  size: 512,
  createdAt: '2026-05-01',
  publishedAt: published ? '2026-05-0' + n : null,
});
const items = [item(2), item(4, false), item(1), item(3)];
const options = GalleryOptions.parse({ enabled: true });
const pick = (data: unknown) =>
  chooseWorks(items, GalleryBlock.parse(data)).map((i) => i.id.at(-1));
describe('portfolio selection', () => {
  it('only considers published works, newest publication first, after filtering', () => {
    expect(pick({ count: 2 })).toEqual(['3', '2']);
    expect(pick({ kind: 'photo', count: 2 })).toEqual(['3', '1']);
    expect(pick({ kind: 'video' })).toEqual(['2']);
  });
  it('keeps a manual order without drafts, duplicates or missing files', () => {
    expect(pick({ source: 'manual', selection: [1, 4, 9, 2, 1].map((n) => item(n).id) })).toEqual([
      '1',
      '2',
    ]);
    expect(pick({ source: 'manual', selection: [item(4).id] })).toEqual([]);
  });
  it('does not disclose unpublished works or private captions', () => {
    expect(publicGallery({ options: { ...options, enabled: false }, items })).toBeNull();
    expect(publicGallery({ options, items: [item(1, false)] })).toBeNull();
    expect(
      publicGallery({ options, items: [{ ...item(1), showTitle: false, showDescription: false }] }),
    ).toMatchObject({ items: [{ title: '', description: '' }] });
  });
  it.each([0, -1, 25, 1.5, '5'])('rejects invalid count %s', (count) => {
    expect(GalleryBlock.safeParse({ count }).success).toBe(false);
  });
  it('upgrades legacy blocks once without changing the hero or resurrecting removed galleries', () => {
    const blocks = defaultBlocks();
    const original = structuredClone(blocks[0]);
    ensureModuleSlots(blocks);
    expect(blocks[0]).toEqual(original);
    expect(blocks.slice(0, 3).map((b) => b.type)).toEqual(['hero', 'catalogue', 'gallery']);
    const url = new URL('https://example.org/api/admin/blocks/default-gallery');
    blocksRoute(blocks, url, 'DELETE', null);
    ensureModuleSlots(blocks);
    expect(blocks.filter((b) => b.type === 'gallery')).toHaveLength(0);
    expect(blocks.filter((b) => b.type === 'catalogue')).toHaveLength(1);
  });
  it('validates custom lists and FAQ content on the server', () => {
    const blocks = defaultBlocks();
    const url = new URL('https://example.org/api/admin/blocks');
    for (const payload of [{ source: 'manual' }, { selection: [item(1).id, item(1).id] }]) {
      expect(() => blocksRoute(blocks, url, 'POST', { type: 'gallery', payload })).toThrow();
    }
    expect(() =>
      blocksRoute(blocks, url, 'POST', {
        type: 'faq',
        payload: { items: [{ question: 'Что?', answer: '  ' }] },
      }),
    ).toThrow();
    expect(blocks).toEqual(defaultBlocks());
  });
});
describe('media range', () => {
  it('supports full, open, clipped and suffix ranges', () => {
    expect(mediaRange(null, 10)).toBeNull();
    expect(mediaRange('bytes=2-4', 10)).toEqual({ offset: 2, length: 3 });
    expect(mediaRange('bytes=7-', 10)).toEqual({ offset: 7, length: 3 });
    expect(mediaRange('bytes=1-30', 10)).toEqual({ offset: 1, length: 9 });
    expect(mediaRange('bytes=-8', 10)).toEqual({ offset: 2, length: 8 });
  });
  it.each(['bytes=10-', 'bytes=3-2', 'bytes=-', 'bytes=-0', 'bad', 'bytes=1-2,3-4'])(
    'rejects %s',
    (s) => {
      expect(mediaRange(s, 10)).toBe(false);
    },
  );
});
