import { describe, expect, it, vi } from 'vitest';
import { serveMedia, upload } from '../../../sites/media';

function storage() {
  return { put: vi.fn(), get: vi.fn(), delete: vi.fn() };
}

function picture(mime: string, contents: string) {
  const body = new FormData();
  body.append('file', new Blob([contents], { type: mime }), 'original');
  return new Request('https://salon.example/api/admin/media', { method: 'POST', body });
}

describe('Sites image storage', () => {
  it.each(['image/jpeg', 'image/webp', 'image/png', 'image/svg+xml'])(
    'rejects a non-image labelled %s before writing to storage',
    async (mime) => {
      const bucket = storage();
      await expect(upload(picture(mime, 'not an image'), bucket)).rejects.toMatchObject({
        status: 415,
      });
      expect(bucket.put).not.toHaveBeenCalled();
    },
  );

  it('accepts vector artwork with an XML declaration and comment', async () => {
    const bucket = storage();
    const svg =
      '<?xml version="1.0"?>\n<!-- mark -->\n<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"/>';
    const response = await upload(picture('image/svg+xml', svg), bucket);
    expect(await response.json()).toMatchObject({
      url: expect.stringMatching(/^\/media\/[\da-f-]+\.svg$/),
    });
    expect(bucket.put).toHaveBeenCalledOnce();
  });

  it('never deletes bundled or traversing paths', async () => {
    const bucket = storage();
    const request = new Request('https://salon.example/api/admin/media', { method: 'DELETE' });
    for (const path of ['/images/cover.webp', '../images/mark.svg', 'logo.svg']) {
      await expect(serveMedia(request, bucket, path)).rejects.toMatchObject({ status: 404 });
    }
    expect(bucket.delete).not.toHaveBeenCalled();
  });
});
