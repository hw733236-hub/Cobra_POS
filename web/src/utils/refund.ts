export type RefundMethod = 'cash' | 'bank';

/** 现金订单默认原路退回钱箱，其他渠道默认银行退款。 */
export function defaultRefundMethod(payChannel: string): RefundMethod {
  return payChannel === 'cash' ? 'cash' : 'bank';
}

export function refundMethodLabel(method: RefundMethod | null | undefined): string {
  return method === 'bank' ? 'Bank transfer' : 'Cash';
}

export function refundMethodHint(method: RefundMethod): string {
  return method === 'cash' ? 'From the cash drawer' : 'Outside the cash drawer';
}
