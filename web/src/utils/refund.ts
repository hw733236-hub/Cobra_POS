export type RefundMethod = 'cash' | 'bank';
export type RefundType = 'full' | 'partial';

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

/** 订单剩余可退金额（fen） */
export function remainingRefundFen(
  payableFen: number,
  refundedFen: number | null | undefined,
): number {
  return Math.max(0, payableFen - (refundedFen ?? 0));
}

/**
 * 按订单总额百分比计算部分退款金额，向下取整到分，
 * 保证百分比输入不会因四舍五入吃满剩余额度。
 */
export function refundAmountFromPercent(
  payableFen: number,
  percent: number,
): number {
  if (!Number.isFinite(percent) || percent <= 0 || payableFen <= 0) {
    return 0;
  }
  return Math.floor((payableFen * percent) / 100);
}

/**
 * 部分退款可选的最大百分比（基于订单总额，保留两位小数）。
 * floor(total × percent / 100) 必须小于剩余金额，因此上限取
 * 剩余金额对应比例之下最小的两位小数，最多 99.99%。
 */
export function maxPartialRefundPercent(
  payableFen: number,
  remainingFen: number,
): number {
  if (payableFen <= 0 || remainingFen <= 1) {
    return 0;
  }
  const hundredths = Math.min(
    9999,
    Math.floor((remainingFen * 10000) / payableFen) - 1,
  );
  return hundredths > 0 ? hundredths / 100 : 0;
}
