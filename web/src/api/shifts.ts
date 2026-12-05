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
  cashRefundFen: number;
  /** 收款合计（未扣退款） */
  grossFen: number;
  /** 合计 = 收款合计 − 退款合计（PRD 4.20） */
  totalFen: number;
  orderCount: number;
  /** 系统应收现金 = 现金收款 − 现金退款 */
  expectedCashFen: number;
  /** 三方渠道缺凭证、待人工确认的订单笔数 */
  missingProofCount: number;
  missingProofFen: number;
}

export interface ShiftDto {
  id: number;
  userId: number;
  status: 'open' | 'closed';
  startedAt: string;
  endedAt: string | null;
  cashCountedFen: number | null;
  cashDiffFen: number | null;
  diffNote: string | null;
}

export interface ShiftCloseResultDto {
  shift: ShiftDto;
  summary: ShiftSummaryDto & { cashCountedFen: number; cashDiffFen: number };
}

export interface EndShiftPayload {
  cashCountedFen: number;
  diffNote?: string;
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

/** 交班对账：录入实盘现金并结束当前班次 */
export function endShift(
  id: number,
  payload: EndShiftPayload,
): Promise<ShiftCloseResultDto> {
  return http.patch(
    `/shifts/${id}/end`,
    payload,
  ) as unknown as Promise<ShiftCloseResultDto>;
}
