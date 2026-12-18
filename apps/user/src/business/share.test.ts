import { describe, expect, it } from 'vitest';
import type { InvoiceData } from '@dft/core';
import { pdfName, whatsappUrl } from './share';

describe('whatsappUrl', () => {
  it('builds a wa.me link for Indian mobiles in any common form', () => {
    for (const p of ['9712345608', '+91 97123 45608', '09712345608', '91-9712345608'])
      expect(whatsappUrl(p, 'Hi ₹4,500')).toBe(
        `https://wa.me/919712345608?text=${encodeURIComponent('Hi ₹4,500')}`,
      );
  });
  it('gives null for numbers that are not Indian mobiles', () => {
    for (const p of ['', null, '12345', '0484 2345678', '5712345608'])
      expect(whatsappUrl(p, 'x')).toBeNull();
  });
});

describe('pdfName', () => {
  const d = (over: Partial<InvoiceData>) =>
    ({
      kind: 'invoice',
      showNumber: true,
      number: 'INV-2026-001',
      date: '2026-12-18',
      billTo: { name: 'Meera Nair' },
      ...over,
    }) as InvoiceData;
  it('uses the number and date', () => expect(pdfName(d({}))).toBe('INV-2026-001-2026-12-18.pdf'));
  it('uses the customer when the number is hidden', () =>
    expect(pdfName(d({ showNumber: false }))).toBe('Meera-Nair-2026-12-18.pdf'));
  it('keeps Malayalam names and drops path characters', () =>
    expect(
      pdfName(d({ number: null, billTo: { name: 'മീര/../x' } as InvoiceData['billTo'] })),
    ).toBe('മീര-x-2026-12-18.pdf'));
});
