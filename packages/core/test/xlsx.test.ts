import { describe, expect, it } from 'vitest';
import { crc32, xlsx } from '../src/index.ts';

/** The stored files of a zip, read back from its local headers. */
function unzip(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset);
  const text = new TextDecoder();
  const files: Record<string, string> = {};
  let at = 0;
  while (view.getUint32(at, true) === 0x04034b50) {
    const crc = view.getUint32(at + 14, true);
    const size = view.getUint32(at + 18, true);
    const nameLen = view.getUint16(at + 26, true);
    const name = text.decode(bytes.subarray(at + 30, at + 30 + nameLen));
    const data = bytes.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    expect(crc32(data)).toBe(crc);
    files[name] = text.decode(data);
    at += 30 + nameLen + size;
  }
  return files;
}

describe('xlsx', () => {
  it('crc32 matches the standard check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('one sheet each, numbers as numbers, text never run as a formula', () => {
    const files = unzip(
      xlsx([
        { name: 'Summary P&L', rows: [['A <b> & "c"', 12.5, '=1+1']] },
        { name: 'Order Breakdown', rows: [] },
      ]),
    );
    expect(Object.keys(files)).toEqual([
      '[Content_Types].xml',
      '_rels/.rels',
      'xl/workbook.xml',
      'xl/_rels/workbook.xml.rels',
      'xl/worksheets/sheet1.xml',
      'xl/worksheets/sheet2.xml',
    ]);
    expect(files['xl/workbook.xml']).toContain('name="Summary P&amp;L"');
    const sheet = files['xl/worksheets/sheet1.xml']!;
    expect(sheet).toContain('A &lt;b&gt; &amp; &quot;c&quot;');
    expect(sheet).toContain('<c><v>12.5</v></c>');
    expect(sheet).toContain('<t xml:space="preserve">=1+1</t>');
    expect(sheet).not.toContain('<f>');
  });
});
