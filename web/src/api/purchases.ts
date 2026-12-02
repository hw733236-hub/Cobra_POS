import type { AxiosResponse } from 'axios';

import http from './http';
import type { ExportedFile } from './orders';

export type PurchaseStatus = 'pending' | 'partial' | 'done' | 'canceled';

export interface PurchaseItemDto {
  id: number;
  purchaseOrderId: number;
  productId: number;
  qty: number;
  priceFen: number;
  receivedQty: number;
  product: { id: number; name: string } | null;
}

export interface PurchaseOrderDto {
  id: number;
  no: string;
  supplierId: number;
  status: PurchaseStatus;
  totalFen: number;
  createdBy: number;
  createdAt: string;
  supplier: { id: number; name: string } | null;
  operator: { id: number; name: string } | null;
  items: PurchaseItemDto[];
}

export interface PurchasePageDto {
  items: PurchaseOrderDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface PurchaseQuery {
  page?: number;
  pageSize?: number;
  supplierId?: number;
  status?: PurchaseStatus;
  from?: string;
  to?: string;
}

export interface PurchaseItemPayload {
  productId: number;
  qty: number;
  priceFen: number;
}

export interface CreatePurchasePayload {
  supplierId: number;
  items: PurchaseItemPayload[];
}

export interface ReceiveItemPayload {
  productId: number;
  qty: number;
}

export function listPurchases(
  query: PurchaseQuery = {},
): Promise<PurchasePageDto> {
  return http.get('/purchases', {
    params: query,
  }) as unknown as Promise<PurchasePageDto>;
}

export function getPurchase(id: number): Promise<PurchaseOrderDto> {
  return http.get(`/purchases/${id}`) as unknown as Promise<PurchaseOrderDto>;
}

export function createPurchase(
  payload: CreatePurchasePayload,
): Promise<PurchaseOrderDto> {
  return http.post(
    '/purchases',
    payload,
  ) as unknown as Promise<PurchaseOrderDto>;
}

/** 到货收货，支持部分收货 */
export function receivePurchase(
  id: number,
  items: ReceiveItemPayload[],
): Promise<PurchaseOrderDto> {
  return http.post(`/purchases/${id}/receive`, {
    items,
  }) as unknown as Promise<PurchaseOrderDto>;
}

export function cancelPurchase(id: number): Promise<PurchaseOrderDto> {
  return http.post(
    `/purchases/${id}/cancel`,
  ) as unknown as Promise<PurchaseOrderDto>;
}

export async function exportPurchases(
  from: string,
  to: string,
): Promise<ExportedFile> {
  const response = (await http.get('/purchases/export', {
    params: { from, to },
    responseType: 'blob',
  })) as unknown as AxiosResponse<Blob>;

  const disposition = String(response.headers['content-disposition'] ?? '');
  const match = /filename="?([^";]+)"?/.exec(disposition);
  return {
    blob: response.data,
    filename: match ? match[1] : 'purchases.csv',
  };
}
