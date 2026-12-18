import { A4, layoutInvoice, type DrawOp, type InvoiceData, type Measure } from '@dft/core';

let fonts: { sans: string; serif: string } | null = null;
function families() {
  if (fonts) return fonts;
  const root = getComputedStyle(document.documentElement);
  const serif = root.getPropertyValue('--disp').trim() || 'Georgia, serif';
  const sans = getComputedStyle(document.body).fontFamily || 'system-ui, sans-serif';
  fonts = { sans, serif };
  return fonts;
}
const font = (size: number, weight: number, f: 'serif' | 'sans', italic = false) =>
  `${italic ? 'italic ' : ''}${weight} ${size}px ${families()[f]}`;

let mctx: CanvasRenderingContext2D | null = null;
/** Text width in points, measured with the same fonts the canvas draws with. */
export const measure: Measure = (s, size, weight, f) => {
  mctx ??= document.createElement('canvas').getContext('2d');
  if (!mctx) return s.length * size * 0.5;
  mctx.font = font(size, weight, f);
  return mctx.measureText(s).width;
};

/** English money for invoices, whatever the app language (spec §9). */
export function invoiceMoney(currency: string) {
  let f: Intl.NumberFormat;
  try {
    f = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency,
      maximumFractionDigits: 2,
      minimumFractionDigits: 0,
    });
  } catch {
    f = new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 2,
    });
  }
  return (n: number) => f.format(n);
}

const cache = new Map<string, Promise<HTMLImageElement | null>>();
function image(src: string) {
  let p = cache.get(src);
  if (!p) {
    p = new Promise((ok) => {
      const img = new Image();
      img.onload = () => ok(img);
      img.onerror = () => ok(null);
      img.src = src;
    });
    if (cache.size > 30) cache.clear();
    cache.set(src, p);
  }
  return p;
}

/** The invoice laid out on A4 pages. */
export function invoicePages(d: InvoiceData): DrawOp[][] {
  return layoutInvoice(d, measure, invoiceMoney(d.currency || 'INR'));
}

/** Draw one page onto a canvas at `scale` pixels per point. */
export async function drawPage(canvas: HTMLCanvasElement, ops: DrawOp[], scale: number) {
  await document.fonts?.ready;
  const imgs = new Map<string, HTMLImageElement | null>();
  for (const op of ops)
    if (op.t === 'image' && !imgs.has(op.src)) imgs.set(op.src, await image(op.src));
  canvas.width = Math.round(A4.w * scale);
  canvas.height = Math.round(A4.h * scale);
  const c = canvas.getContext('2d');
  if (!c) return;
  c.setTransform(scale, 0, 0, scale, 0, 0);
  c.fillStyle = '#fff';
  c.fillRect(0, 0, A4.w, A4.h);
  for (const op of ops) {
    switch (op.t) {
      case 'text':
        c.font = font(op.size, op.weight, op.font, op.italic);
        c.fillStyle = op.color;
        c.textAlign = op.align ?? 'left';
        c.textBaseline = 'alphabetic';
        c.fillText(op.s, op.x, op.y);
        break;
      case 'rect':
        c.beginPath();
        c.roundRect(op.x, op.y, op.w, op.h, op.r ?? 0);
        if (op.fill) {
          c.fillStyle = op.fill;
          c.fill();
        }
        if (op.stroke) {
          c.strokeStyle = op.stroke;
          c.lineWidth = 1;
          c.stroke();
        }
        break;
      case 'line':
        c.beginPath();
        c.moveTo(op.x1, op.y1);
        c.lineTo(op.x2, op.y2);
        c.strokeStyle = op.color;
        c.lineWidth = op.width;
        c.stroke();
        break;
      case 'image': {
        const img = imgs.get(op.src);
        if (!img) break;
        // Fit inside the box, keeping the picture's shape.
        const k = Math.min(op.w / img.naturalWidth, op.h / img.naturalHeight);
        const w = img.naturalWidth * k;
        const h = img.naturalHeight * k;
        c.drawImage(img, op.x + (op.w - w) / 2, op.y + (op.h - h) / 2, w, h);
        break;
      }
      case 'stamp': {
        c.save();
        c.translate(op.x, op.y);
        c.rotate(-0.21);
        c.font = font(15, 600, 'sans');
        const w = c.measureText(op.s).width + 20;
        c.strokeStyle = op.color;
        c.lineWidth = 2;
        c.globalAlpha = 0.85;
        c.beginPath();
        c.roundRect(-w / 2, -14, w, 26, 4);
        c.stroke();
        c.fillStyle = op.color;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(op.s, 0, 0);
        c.restore();
        break;
      }
    }
  }
}
