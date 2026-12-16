// Make small covers in the browser so browsing a grid never requires downloading
// every original video. Failure is non-fatal (the original remains playable).
export async function thumbnail(file: File): Promise<Blob | null> {
  if (file.type.startsWith('image/') && file.size < 400 * 1024) return null;
  const video = file.type.startsWith('video/') ? document.createElement('video') : undefined;
  const url = URL.createObjectURL(file);
  let timer = 0;
  try {
    let source: HTMLVideoElement | HTMLImageElement;
    if (video) {
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      await new Promise<void>((resolve, reject) => {
        timer = window.setTimeout(reject, 6500);
        video.onloadeddata = () => resolve();
        video.onerror = () => reject();
        video.src = url + '#t=0.15';
      });
      source = video;
    } else {
      const img = new Image();
      img.src = url;
      await img.decode();
      source = img;
    }
    const w = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
    const h = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
    const scale = Math.min(1160 / Math.max(w, h), 1);
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx || !w || !h) return null;
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    if (video) {
      video.removeAttribute('src');
      video.load();
    }
    URL.revokeObjectURL(url);
  }
}
