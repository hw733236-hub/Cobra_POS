import { describe, expect, it } from 'vitest';
import { dateOnly, formatReportDate } from '../date';

describe('date', () => {
  it('formats local dates as YYYY-MM-DD', () => {
    expect(dateOnly(new Date(2020, 0, 5))).toBe('2020-01-05');
    expect(dateOnly(new Date(2026, 11, 2))).toBe('2026-12-02');
  });

  it('keeps the local calendar day for ISO timestamps', () => {
    const local = new Date(2020, 0, 15, 10, 30);
    expect(formatReportDate(local.toISOString())).toBe('2020-01-15');
  });

  it('falls back to the date prefix for invalid values', () => {
    expect(formatReportDate('not-a-date')).toBe('not-a-date');
  });
});
