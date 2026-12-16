import { describe, expect, it } from 'vitest';
import { GalleryBlock, GalleryOptions, WorkDetails, type Work } from '@molodost/shared';
import { activeWorks, chooseWorks } from '../../utils/gallery';
import { mediaRange, publicGallery } from '../../../sites/gallery';
import { defaultBlocks, ensureModuleSlots, blocksRoute } from '../../../sites/content';

const item = (n: number, archived = false): Work => ({
  ...WorkDetails.parse({ archived, title: 'Название', description: 'Подпись' }),
  id: 'ac48030a-5d53-4c73-9c42-8a2ef315cf0' + n,
  thumbnail: false,
  mime: n === 2 ? 'video/mp4' : 'image/webp',
  size: 512,
  createdAt: '2026-05-01',
  publishedAt: '2026-05-0' + n,
});
const items = [item(2), item(4, true), item(1), item(3)];
const options = GalleryOptions.parse({ enabled: true });
const pick = (data: unknown) =>
  chooseWorks(items, GalleryBlock.parse(data)).map((i) => i.id.at(-1));
describe('portfolio selection', () => {
  it('starts active, including old drafts, and respects an explicit archive flag', () => {
    expect(WorkDetails.parse({}).archived).toBe(false);
    expect(WorkDetails.parse({ published: false }).archived).toBe(false);
    expect(WorkDetails.parse({ archived: true, published: true }).archived).toBe(true);
    expect(WorkDetails.partial().parse({ title: 'Новое название' })).not.toHaveProperty('archived');
  });
  it('orders undated works by upload time and leaves the original array intact', () => {
    const old = { ...item(1), publishedAt: null, createdAt: '2026-05-03' };
    const all = [item(2), old, item(4, true)];
    expect(activeWorks(all)).toEqual([old, item(2)]);
    expect(all[0]).toEqual(item(2));
  });
  it('only considers active works, newest publication first, after filtering', () => {
    expect(pick({ count: 2 })).toEqual(['3', '2']);
    expect(pick({ kind: 'photo', count: 2 })).toEqual(['3', '1']);
    expect(pick({ kind: 'video' })).toEqual(['2']);
  });
  it('keeps a manual order without archived works, duplicates or missing files', () => {
    expect(pick({ source: 'manual', selection: [1, 4, 9, 2, 1].map((n) => item(n).id) })).toEqual([
      '1',
      '2',
    ]);
    expect(pick({ source: 'manual', selection: [item(4).id] })).toEqual([]);
  });
  it('restores an archived work to its original position in a manual selection', () => {
    const block = GalleryBlock.parse({ source: 'manual', selection: [item(4).id, item(1).id] });
    expect(chooseWorks(items, block)).toEqual([item(1)]);
    const restored = items.map((work) => ({ ...work, archived: false }));
    expect(chooseWorks(restored, block)).toEqual([item(4), item(1)]);
  });
  it('does not disclose archived works or private captions', () => {
    expect(publicGallery({ options: { ...options, enabled: false }, items })).toBeNull();
    expect(publicGallery({ options, items: [item(1, true)] })).toBeNull();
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
