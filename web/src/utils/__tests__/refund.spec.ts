import { describe, expect, it } from 'vitest';

import {
  defaultRefundMethod,
  maxPartialRefundPercent,
  refundAmountFromPercent,
  refundMethodHint,
  refundMethodLabel,
  remainingRefundFen,
} from '@/utils/refund';

describe('refund helpers', () => {
  it('defaults cash sales to cash refunds and other channels to bank', () => {
    expect(defaultRefundMethod('cash')).toBe('cash');
    expect(defaultRefundMethod('kpay')).toBe('bank');
    expect(defaultRefundMethod('wave')).toBe('bank');
    expect(defaultRefundMethod('trusty')).toBe('bank');
  });

  it('labels refund routes for the order detail and confirmation', () => {
    expect(refundMethodLabel('cash')).toBe('Cash');
    expect(refundMethodLabel('bank')).toBe('Bank transfer');
    expect(refundMethodLabel(null)).toBe('Cash');
    expect(refundMethodHint('cash')).toBe('From the cash drawer');
    expect(refundMethodHint('bank')).toBe('Outside the cash drawer');
  });

  it('computes partial refund amounts from the order total in fen', () => {
    expect(refundAmountFromPercent(3500, 30)).toBe(1050);
    expect(refundAmountFromPercent(3500, 33.33)).toBe(1166);
    expect(refundAmountFromPercent(3500, 0)).toBe(0);
    expect(refundAmountFromPercent(3500, -10)).toBe(0);
    expect(refundAmountFromPercent(0, 50)).toBe(0);
  });

  it('keeps part of the balance refundable when selecting a percentage', () => {
    expect(maxPartialRefundPercent(3500, 3500)).toBe(99.99);
    expect(refundAmountFromPercent(3500, 99.99)).toBe(3499);
    expect(maxPartialRefundPercent(3500, 2450)).toBe(69.99);
    expect(refundAmountFromPercent(3500, 69.99)).toBe(2449);
    expect(maxPartialRefundPercent(3500, 1)).toBe(0);
    expect(maxPartialRefundPercent(3500, 0)).toBe(0);
  });

  it('reports the remaining refundable balance', () => {
    expect(remainingRefundFen(3500, 1050)).toBe(2450);
    expect(remainingRefundFen(3500, 3500)).toBe(0);
    expect(remainingRefundFen(3500, 4000)).toBe(0);
    expect(remainingRefundFen(3500, undefined)).toBe(3500);
  });
});
