/** Share images: progress card and quiz score. */
export interface ShareLine {
  label: string;
  value: string;
}

/** Draws the progress card as a 1080×1350 PNG (no amounts unless the user allows them). */
export async function progressImage(
  title: string,
  lines: ShareLine[],
  foot: string,
): Promise<Blob | null> {
  const c = document.createElement('canvas');
  c.width = 1080;
  c.height = 1350;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#0a1233'; // Midnight navy, as the app
  g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#ffffff';
  g.font = '800 64px Urbanist, system-ui, sans-serif';
  wrap(g, title, 90, 190, 900, 76);
  let y = 420;
  for (const l of lines) {
    g.globalAlpha = 0.8;
    g.font = '400 40px system-ui, sans-serif';
    g.fillText(l.label, 90, y);
    g.globalAlpha = 1;
    g.font = '700 88px system-ui, sans-serif';
    g.fillText(l.value, 90, y + 100);
    y += 220;
  }
  g.globalAlpha = 0.85;
  g.font = '500 36px system-ui, sans-serif';
  g.fillText(foot, 90, c.height - 90);
  return new Promise((res) => c.toBlob((b) => res(b), 'image/png'));
}

function wrap(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  w: number,
  lh: number,
) {
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (g.measureText(next).width > w && line) {
      g.fillText(line, x, y);
      line = word;
      y += lh;
    } else line = next;
  }
  if (line) g.fillText(line, x, y);
}

/** Share a PNG through the phone's share sheet, or download it. */
export async function shareImage(
  blob: Blob,
  name: string,
  text: string,
): Promise<'shared' | 'saved' | 'failed'> {
  const file = new File([blob], name, { type: 'image/png' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] })) {
    try {
      await nav.share({ files: [file], text });
      return 'shared';
    } catch (e) {
      if ((e as DOMException)?.name === 'AbortError') return 'shared';
    }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return 'saved';
  } catch {
    return 'failed';
  }
}
