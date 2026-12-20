import { pdfFromJpegs, type DrawOp, type InvoiceData } from '@dft/core';
import { drawPage, invoicePages } from './invoiceCanvas';

const PDF_SCALE = 2.2;

function jpeg(canvas: HTMLCanvasElement): Promise<Uint8Array> {
  return new Promise((ok, fail) =>
    canvas.toBlob(
      (b) =>
        b ? void b.arrayBuffer().then((x) => ok(new Uint8Array(x)), fail) : fail(new Error('pdf')),
      'image/jpeg',
      0.9,
    ),
  );
}

/** A4 pages of draw operations as a PDF (each page a JPEG drawn on a canvas, so ₹ and Malayalam
 * names print). */
export async function pagesToPdf(ops: DrawOp[][], name: string): Promise<File> {
  const pages = [];
  for (const page of ops) {
    const c = document.createElement('canvas');
    await drawPage(c, page, PDF_SCALE);
    pages.push({ jpeg: await jpeg(c), width: c.width, height: c.height });
  }
  const bytes = pdfFromJpegs(pages);
  return new File([bytes], name, { type: 'application/pdf' });
}

/** The invoice as a PDF file. */
export function buildPdf(d: InvoiceData, name: string): Promise<File> {
  return pagesToPdf(invoicePages(d), name);
}

/** "INV-2026-001-18-12-2026.pdf", or the customer's name when there is no number. */
export function pdfName(d: InvoiceData): string {
  const base =
    (d.showNumber && d.number) || d.billTo.name || (d.kind === 'receipt' ? 'receipt' : 'invoice');
  const safe = `${base}-${d.date}`.replace(/[^\p{L}\p{M}\p{N}-]+/gu, '-').replace(/-+/g, '-');
  return `${safe.slice(0, 80)}.pdf`;
}

/** True where the browser can hand a file to the system share sheet (most phones). */
export function canShareFiles(): boolean {
  try {
    const f = new File([new Uint8Array(1)], 'x.pdf', { type: 'application/pdf' });
    return typeof navigator.canShare === 'function' && navigator.canShare({ files: [f] });
  } catch {
    return false;
  }
}

/**
 * Open the system share sheet with the PDF and a message. Call it straight from the tap: phones
 * refuse a share that starts after the tap has been spent waiting for something else.
 */
export async function shareFile(file: File, text: string): Promise<'ok' | 'cancel' | 'fail'> {
  try {
    await navigator.share({ files: [file], text });
    return 'ok';
  } catch (e) {
    return (e as { name?: string } | null)?.name === 'AbortError' ? 'cancel' : 'fail';
  }
}

/** Download the file to this device. */
export function saveFile(file: File) {
  const url = URL.createObjectURL(file);
  const a = document.createElement('a');
  a.href = url;
  a.download = file.name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** wa.me link for an Indian mobile (10 digits, or with 91/+91/0 in front); null if not one. */
export function whatsappUrl(phone: string | null | undefined, text: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '');
  const m = /^(?:91|0)?([6-9]\d{9})$/.exec(digits);
  const enc = encodeURIComponent(text);
  return m ? `https://wa.me/91${m[1]}?text=${enc}` : null;
}
