import type { AxiosResponse } from 'axios';
import http from './http';
import type { PayChannel } from './payment-accounts';
import type { RefundMethod } from '@/utils/refund';

export interface OrderItemDto {
  id: number;
  productId: number;
  name: string;
  priceFen: number;
  qty: number;
  amountFen: number;
}

export interface OrderRefundDto {
  id: number;
  orderId: number;
  amountFen: number;
  method: RefundMethod;
  reason: string;
  restocked: boolean;
  refundedBy: number;
  createdAt: string;
  refundedByUser: { id: number; name: string };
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
  status: 'completed' | 'partially_refunded' | 'refunded';
  clientOrderNo: string;
  createdAt: string;
  syncedAt: string | null;
  refundedAt?: string | null;
  refundReason?: string | null;
  refundedBy?: number | null;
  refundedFen?: number;
  refundMethod?: RefundMethod | null;
  restocked?: boolean | null;
  user: { id: number; name: string };
  refundedByUser?: { id: number; name: string } | null;
  refunds?: OrderRefundDto[];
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

export interface RefundOrderPayload {
  reason: string;
  amountFen: number;
  refundMethod: RefundMethod;
  restock?: boolean;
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

/** 订单退款（仅店长）：支持部分退款与多次退款，退完剩余金额后回补库存 */
export function refundOrder(
  id: number,
  payload: RefundOrderPayload,
): Promise<OrderDto> {
  return http.post(
    `/orders/${id}/refund`,
    payload,
  ) as unknown as Promise<OrderDto>;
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
