/** Accepted image types for logos, QR codes and signatures. */
export const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_BYTES = 150 * 1024;

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((ok, fail) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => fail(new Error('bad_image'));
    img.src = src;
  });
}

/**
 * A picture as a data URL no wider or taller than `max` px and at most 150 KB, so it fits the
 * project's business details and the invoice snapshot. PNG is kept when small enough (sharp QR
 * codes); otherwise JPEG at falling quality on a white background.
 */
export async function imageToDataUrl(file: Blob, max = 600): Promise<string> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('bad_image');
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (!w || !h) throw new Error('bad_image');
    for (let size = max; size >= 120; size = Math.round(size * 0.75)) {
      const k = Math.min(1, size / Math.max(w, h));
      const cw = Math.max(1, Math.round(w * k));
      const ch = Math.max(1, Math.round(h * k));
      const c = document.createElement('canvas');
      c.width = cw;
      c.height = ch;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, cw, ch);
      const asPng = c.toDataURL('image/png');
      if (file.type === 'image/png' && asPng.length * 0.75 <= MAX_BYTES) return asPng;
      const bg = document.createElement('canvas');
      bg.width = cw;
      bg.height = ch;
      const b = bg.getContext('2d')!;
      b.fillStyle = '#fff';
      b.fillRect(0, 0, cw, ch);
      b.drawImage(c, 0, 0);
      for (const q of [0.85, 0.7, 0.55]) {
        const jpg = bg.toDataURL('image/jpeg', q);
        if (jpg.length * 0.75 <= MAX_BYTES) return jpg;
      }
      w = cw;
      h = ch;
    }
    throw new Error('bad_image');
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A receipt photo made small enough to upload: phone cameras give 2–6 MB, so anything bigger than
 * `max` px or `limit` bytes is redrawn as a JPEG (longest side `max`, then smaller) until it fits.
 * Small photos are kept as they are.
 */
export async function shrinkPhoto(file: File, limit: number, max = 1600): Promise<File> {
  if (!IMAGE_TYPES.includes(file.type)) throw new Error('bad_image');
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!w || !h) throw new Error('bad_image');
    if (file.size <= limit && Math.max(w, h) <= max) return file;
    for (let size = max; size >= 400; size = Math.round(size * 0.75)) {
      const k = Math.min(1, size / Math.max(w, h));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(w * k));
      c.height = Math.max(1, Math.round(h * k));
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      for (const q of [0.82, 0.65]) {
        const blob = await new Promise<Blob | null>((ok) => c.toBlob(ok, 'image/jpeg', q));
        if (blob && blob.size <= limit) {
          const name = file.name.replace(/\.[^.]*$/, '') || 'receipt';
          return new File([blob], `${name}.jpg`, { type: 'image/jpeg' });
        }
      }
    }
    throw new Error('bad_image');
  } finally {
    URL.revokeObjectURL(url);
  }
}
