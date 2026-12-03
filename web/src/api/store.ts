import http from './http';

export interface StoreDto {
  id: number;
  name: string;
  address: string | null;
  phone: string | null;
  businessHours: string | null;
  code: string | null;
  status: boolean;
  /** 退款时效（小时）：0 表示不限时间 */
  refundWindowHours: number;
}

export interface UpdateStorePayload {
  name?: string;
  address?: string;
  phone?: string;
  businessHours?: string;
  code?: string;
  refundWindowHours?: number;
}

/** 单门店配置 */
export function getStore(): Promise<StoreDto> {
  return http.get('/store') as unknown as Promise<StoreDto>;
}

/** 更新门店信息（仅店长） */
export function updateStore(payload: UpdateStorePayload): Promise<StoreDto> {
  return http.patch('/store', payload) as unknown as Promise<StoreDto>;
}
