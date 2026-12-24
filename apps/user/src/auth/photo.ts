export const PHOTO_ACCEPT = 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png';

/** iPhones can hand over a photo with no type, or a generic one: the file name decides then. */
export function isPhoto({ type, name }: { type: string; name: string }): boolean {
  if (/^image\/(jpeg|png|webp)$/i.test(type)) return true;
  return (!type || type === 'application/octet-stream') && /\.(jpe?g|png)$/i.test(name);
}

/** Resize a chosen photo to a 192px square JPEG data URL, cropping to the centre (§10.1). */
export function photoToDataUrl(file: File, size = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    if (!isPhoto(file)) return reject(new Error('type'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const s = Math.min(img.width, img.height);
      c.getContext('2d')!.drawImage(
        img,
        (img.width - s) / 2,
        (img.height - s) / 2,
        s,
        s,
        0,
        0,
        size,
        size,
      );
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('decode'));
    };
    img.src = url;
  });
}

/** Decoded here: the live site's Content-Security-Policy does not let fetch() read data: URLs. */
export async function dataUrlToBlob(dataUrl: string): Promise<Blob> {
  const [head = '', data = ''] = dataUrl.split(',');
  const bytes = Uint8Array.from(atob(data), (c) => c.charCodeAt(0));
  return new Blob([bytes], { type: head.slice(5, head.indexOf(';')) });
}
