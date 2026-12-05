import { describe, expect, it } from 'vitest';

import {
  defaultRefundMethod,
  isRefundChannel,
  maxPartialRefundPercent,
  refundActionLabel,
  refundAmountFromPercent,
  refundDeadlineFor,
  refundMethodHint,
  refundMethodIcon,
  refundMethodLabel,
  refundWindowExpired,
  refundWindowLabel,
  remainingRefundFen,
} from '@/utils/refund';

describe('refund helpers', () => {
  it('defaults to the original payment channel when it stays enabled', () => {
    expect(defaultRefundMethod('cash')).toBe('cash');
    expect(defaultRefundMethod('kpay')).toBe('kpay');
    expect(defaultRefundMethod('wave')).toBe('wave');
    expect(defaultRefundMethod('trusty')).toBe('trusty');
  });

  it('falls back to the first enabled channel when the original is off', () => {
    expect(defaultRefundMethod('cash', ['kpay', 'wave'])).toBe('kpay');
    expect(defaultRefundMethod('trusty', ['cash', 'trusty'])).toBe('trusty');
    expect(defaultRefundMethod('cash', [])).toBeNull();
  });

  it('distinguishes selectable channels from the legacy bank route', () => {
    expect(isRefundChannel('cash')).toBe(true);
    expect(isRefundChannel('kpay')).toBe(true);
    expect(isRefundChannel('bank')).toBe(false);
  });

  it('labels refund channels for the order detail and confirmation', () => {
    expect(refundMethodLabel('cash')).toBe('Cash');
    expect(refundMethodLabel('kpay')).toBe('Kpay');
    expect(refundMethodLabel('wave')).toBe('Wave');
    expect(refundMethodLabel('trusty')).toBe('Trusty');
    expect(refundMethodLabel('bank')).toBe('Bank transfer');
    expect(refundMethodLabel(null)).toBe('Select a channel');
    expect(refundMethodHint('cash')).toBe('From the cash drawer');
    expect(refundMethodHint('kpay')).toBe('Outside the cash drawer');
    expect(refundMethodIcon('kpay')).toBe('qr_code');
  });

  it('computes partial refund amounts from the order total in fen', () => {
    expect(refundAmountFromPercent(3500, 30)).toBe(1050);
    expect(refundAmountFromPercent(3500, 33.33)).toBe(1166);
    expect(refundAmountFromPercent(3500, 0)).toBe(0);
    expect(refundAmountFromPercent(3500, -10)).toBe(0);
    expect(refundAmountFromPercent(0, 50)).toBe(0);
  });

  it('allows a partial percentage up to the full remaining balance', () => {
    expect(maxPartialRefundPercent(3500, 3500)).toBe(100);
    expect(refundAmountFromPercent(3500, 100)).toBe(3500);
    expect(maxPartialRefundPercent(3500, 2450)).toBe(70.02);
    expect(refundAmountFromPercent(3500, 70.02)).toBe(2450);
    expect(maxPartialRefundPercent(3500, 1)).toBe(0.05);
    expect(maxPartialRefundPercent(3500, 0)).toBe(0);
  });

  it('caps a 100% partial refund at the remaining balance after prior refunds', () => {
    expect(refundAmountFromPercent(7000, 100)).toBe(7000);
    expect(maxPartialRefundPercent(7000, 4900)).toBe(70.01);
    expect(refundAmountFromPercent(7000, 70.01)).toBe(4900);
    expect(Math.min(refundAmountFromPercent(7000, 100), 4900)).toBe(4900);
  });

  it('reports the remaining refundable balance', () => {
    expect(remainingRefundFen(3500, 1050)).toBe(2450);
    expect(remainingRefundFen(3500, 3500)).toBe(0);
    expect(remainingRefundFen(3500, 4000)).toBe(0);
    expect(remainingRefundFen(3500, undefined)).toBe(3500);
  });

  it('formats the refund window for settings and policy pages', () => {
    expect(refundWindowLabel(0)).toBe('No time limit');
    expect(refundWindowLabel(1)).toBe('1 hour after sale');
    expect(refundWindowLabel(24)).toBe('24 hours after sale');
  });

  it('computes the refund deadline and expiry from the sale time', () => {
    const created = '2026-12-03T00:00:00.000Z';
    const deadline = refundDeadlineFor(created, 24);
    expect(deadline?.toISOString()).toBe('2026-12-04T00:00:00.000Z');

    const justBefore = new Date('2026-12-03T23:59:59.999Z').getTime();
    expect(refundWindowExpired(created, 24, justBefore)).toBe(false);
    const justAfter = new Date('2026-12-04T00:00:00.001Z').getTime();
    expect(refundWindowExpired(created, 24, justAfter)).toBe(true);
  });

  it('never expires when the window is zero or the date is invalid', () => {
    expect(refundDeadlineFor('2026-12-03T00:00:00.000Z', 0)).toBeNull();
    expect(refundWindowExpired('2026-12-03T00:00:00.000Z', 0)).toBe(false);
    expect(refundDeadlineFor('not-a-date', 24)).toBeNull();
    expect(refundWindowExpired('not-a-date', 24)).toBe(false);
  });

  it('keeps the refund entry visible with a reason after the refund', () => {
    // 部分退款后仍有余额：按钮保持可点
    expect(refundActionLabel('partially_refunded', 7000, false)).toBe('Refund');
    // 全部退完：按钮禁用并说明已退完
    expect(refundActionLabel('refunded', 0, false)).toBe('Fully refunded');
    expect(refundActionLabel('partially_refunded', 0, false)).toBe(
      'Fully refunded',
    );
    // 超出时效：按钮禁用并说明已过期
    expect(refundActionLabel('completed', 3500, true)).toBe('Refund expired');
    // 退完优先于过期，避免同时给出两种原因
    expect(refundActionLabel('refunded', 0, true)).toBe('Fully refunded');
  });
});
