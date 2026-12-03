import { describe, expect, it } from 'vitest';

import {
  defaultRefundMethod,
  refundMethodHint,
  refundMethodLabel,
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
});
