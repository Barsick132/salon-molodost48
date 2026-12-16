import type { Gallery, GalleryBlock, Work } from '@molodost/shared';

export const emptyGallery = (): Gallery => ({
  options: {
    enabled: false,
    inNav: true,
    title: 'Наши работы',
    description: '',
    showTitles: true,
    showDescriptions: true,
  },
  items: [],
});

export const isVideo = (item: Work) => item.mime.startsWith('video/');
export const workUrl = (item: Work, admin = false, preview = false) =>
  admin && /^example-(copper|nails|eyes|women|manicure|men)$/.test(item.id)
    ? '/images/' + item.id.slice(8) + '.webp'
    : (admin ? '/api/admin/gallery/files/' : '/api/gallery/files/') +
      item.id +
      (preview && item.thumbnail ? '/preview' : '');

export function activeWorks(items: Work[]) {
  return items
    .filter((i) => !i.archived)
    .sort((a, b) => (b.publishedAt ?? b.createdAt).localeCompare(a.publishedAt ?? a.createdAt));
}

export function chooseWorks(items: Work[], block: GalleryBlock) {
  const visible = activeWorks(items);
  if (block.source === 'manual') {
    const byId = new Map(visible.map((item) => [item.id, item]));
    return [...new Set(block.selection)].flatMap((id) => byId.get(id) ?? []);
  }
  return visible
    .filter((item) => block.kind === 'all' || isVideo(item) === (block.kind === 'video'))
    .slice(0, block.count);
}
