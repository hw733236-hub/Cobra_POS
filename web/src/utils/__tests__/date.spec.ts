import { describe, expect, it } from 'vitest';
import {
  dateOnly,
  formatDateLabel,
  formatMonthLabel,
  formatReportDate,
  parseDateOnly,
} from '../date';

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

  it('parses YYYY-MM-DD in local time without a UTC shift', () => {
    const parsed = parseDateOnly('2026-12-01');
    expect(parsed.getFullYear()).toBe(2026);
    expect(parsed.getMonth()).toBe(11);
    expect(parsed.getDate()).toBe(1);
    expect(dateOnly(parsed)).toBe('2026-12-01');
  });

  it('renders English date labels regardless of the device locale', () => {
    expect(formatDateLabel('2026-12-01')).toBe('1 Dec 2026');
    expect(formatDateLabel('2026-01-31')).toBe('31 Jan 2026');
    expect(formatDateLabel('2026-06-05')).toBe('5 Jun 2026');
  });

  it('returns the raw value when a label cannot be parsed', () => {
    expect(formatDateLabel('')).toBe('');
    expect(formatDateLabel('15/01/2026')).toBe('15/01/2026');
  });

  it('labels calendar months in English', () => {
    expect(formatMonthLabel(new Date(2026, 11, 1))).toBe('Dec 2026');
    expect(formatMonthLabel(new Date(2026, 0, 31))).toBe('Jan 2026');
    expect(formatMonthLabel(new Date(Number.NaN))).toBe('');
  });
});
