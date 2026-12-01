import type { AxiosResponse } from 'axios';
import http from './http';
import type { PayChannel } from './payment-accounts';

export interface OrderItemDto {
  id: number;
  productId: number;
  name: string;
  priceFen: number;
  qty: number;
  amountFen: number;
}

export interface OrderDto {
  id: number;
  orderNo: string;
  userId: number;
  shiftId: number | null;
  subtotalFen: number;
  discountFen: number;
  payableFen: number;
  payChannel: PayChannel;
  proofUrl: string | null;
  status: 'completed' | 'refunded';
  clientOrderNo: string;
  createdAt: string;
  syncedAt: string | null;
  user: { id: number; name: string };
  items: OrderItemDto[];
}

export interface OrderPageDto {
  items: OrderDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface OrderQuery {
  page?: number;
  pageSize?: number;
  range?: 'today' | 'week' | 'all';
  payChannel?: PayChannel;
  minFen?: number;
  maxFen?: number;
}

export interface ExportedFile {
  blob: Blob;
  filename: string;
}

export interface CreateOrderPayload {
  clientOrderNo: string;
  items: { productId: number; qty: number }[];
  payChannel: PayChannel;
  discountFen?: number;
  proofUrl?: string;
}

/** 下单收款：金额由服务端重算，clientOrderNo 保证幂等 */
export function createOrder(payload: CreateOrderPayload): Promise<OrderDto> {
  return http.post('/orders', payload) as unknown as Promise<OrderDto>;
}

export function listOrders(query: OrderQuery = {}): Promise<OrderPageDto> {
  return http.get('/orders', {
    params: query,
  }) as unknown as Promise<OrderPageDto>;
}

export function getOrder(id: number): Promise<OrderDto> {
  return http.get(`/orders/${id}`) as unknown as Promise<OrderDto>;
}

/** 导出指定时间段的订单 CSV（from / to 为 ISO 日期字符串） */
export async function exportOrders(
  from: string,
  to: string,
): Promise<ExportedFile> {
  const response = (await http.get('/orders/export', {
    params: { from, to },
    responseType: 'blob',
  })) as unknown as AxiosResponse<Blob>;

  const disposition = String(response.headers['content-disposition'] ?? '');
  const match = /filename="?([^";]+)"?/.exec(disposition);
  return {
    blob: response.data,
    filename: match ? match[1] : 'orders.csv',
  };
}
