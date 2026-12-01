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

export interface ShiftDto {
  id: number;
  userId: number;
  status: 'open' | 'closed';
  startedAt: string;
  endedAt: string | null;
}

/** 当前进行中的班次；无班次时返回 null */
export function getCurrentShift(): Promise<ShiftSummaryDto | null> {
  return http.get(
    '/shifts/current',
  ) as unknown as Promise<ShiftSummaryDto | null>;
}

/** 开始当班；已有进行中的班次则直接返回该班次（幂等） */
export function startShift(): Promise<ShiftDto> {
  return http.post('/shifts/start') as unknown as Promise<ShiftDto>;
}
