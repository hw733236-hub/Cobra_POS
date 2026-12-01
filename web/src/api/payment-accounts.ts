import http from './http';

export type PayChannel = 'cash' | 'kpay' | 'wave' | 'trusty';

export interface PaymentAccountDto {
  channel: PayChannel;
  merchantNo: string | null;
  qrCodeUrl: string | null;
  enabled: boolean;
}

export interface UpdatePaymentAccountPayload {
  enabled?: boolean;
  merchantNo?: string;
  qrCodeUrl?: string;
}

/** 全部收款渠道（含未启用） */
export function listPaymentAccounts(): Promise<PaymentAccountDto[]> {
  return http.get(
    '/payment-accounts',
  ) as unknown as Promise<PaymentAccountDto[]>;
}

/** 配置收款渠道（仅店长） */
export function updatePaymentAccount(
  channel: PayChannel,
  payload: UpdatePaymentAccountPayload,
): Promise<PaymentAccountDto> {
  return http.patch(
    `/payment-accounts/${channel}`,
    payload,
  ) as unknown as Promise<PaymentAccountDto>;
}
