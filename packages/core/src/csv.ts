/** CSV text (RFC 4180, CRLF). Text cells that a spreadsheet would run as a formula get a ' first. */
export function toCsv(rows: readonly (readonly (string | number)[])[]): string {
  return rows
    .map((r) =>
      r
        .map((c) => {
          if (typeof c === 'number') return Number.isFinite(c) ? String(c) : '';
          let s = c;
          if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
          return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
        })
        .join(','),
    )
    .map((l) => `${l}\r\n`)
    .join('');
}
