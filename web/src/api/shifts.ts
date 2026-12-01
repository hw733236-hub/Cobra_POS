import http from './http';

export interface ShiftSummaryDto {
  shiftId: number;
  startedAt: string;
  status: 'open' | 'closed';
  cashFen: number;
  kpayFen: number;
  waveFen: number;
  trustyFen: number;
  refundFen: number;
  totalFen: number;
  orderCount: number;
}

/** 当前进行中的班次；无班次时返回 null */
export function getCurrentShift(): Promise<ShiftSummaryDto | null> {
  return http.get(
    '/shifts/current',
  ) as unknown as Promise<ShiftSummaryDto | null>;
}
