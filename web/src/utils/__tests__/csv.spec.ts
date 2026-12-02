import { describe, expect, it } from 'vitest';
import { buildCsv, csvCell } from '../csv';

describe('csv', () => {
  it('escapes commas, quotes and newlines', () => {
    expect(csvCell('plain')).toBe('plain');
    expect(csvCell('a,b')).toBe('"a,b"');
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell('line\nbreak')).toBe('"line\nbreak"');
    expect(csvCell(null)).toBe('');
    expect(csvCell(12)).toBe('12');
  });

  it('builds CRLF rows with a UTF-8 BOM', () => {
    const text = buildCsv([
      ['Name', 'Amount'],
      ['Rent, utilities', 300],
    ]);

    expect(text.startsWith('\uFEFF')).toBe(true);
    expect(text.slice(1)).toBe('Name,Amount\r\n"Rent, utilities",300\r\n');
  });
});
