import http from './http';

export type StockLogType =
  | 'purchase_in'
  | 'manual_in'
  | 'manual_out'
  | 'sale_out'
  | 'check'
  | 'refund_in';

export interface InventoryItemDto {
  id: number;
  name: string;
  category: { id: number; name: string } | null;
  unit: string | null;
  priceFen: number;
  costFen: number;
  stock: number;
  safetyStock: number;
  stockValueFen: number;
  lowStock: boolean;
}

export interface InventoryPageDto {
  items: InventoryItemDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface InventoryQuery {
  page?: number;
  pageSize?: number;
  categoryId?: number;
  keyword?: string;
  lowStock?: boolean;
}

export interface StockLogDto {
  id: number;
  productId: number;
  type: StockLogType;
  qty: number;
  balance: number;
  refType: string | null;
  refId: number | null;
  operatorId: number;
  createdAt: string;
  product: { id: number; name: string };
  operator: { id: number; name: string };
}

export interface StockLogPageDto {
  items: StockLogDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface StockLogQuery {
  page?: number;
  pageSize?: number;
  productId?: number;
  type?: StockLogType;
  from?: string;
  to?: string;
}

export interface StockInPayload {
  productId: number;
  qty: number;
  costFen?: number;
}

export interface StockOutPayload {
  productId: number;
  qty: number;
}

export interface StockCheckPayload {
  items: Array<{ productId: number; countedQty: number }>;
  note?: string;
}

/** 盘点差异单明细行 */
export interface StockCheckLineDto {
  id: number;
  productId: number;
  productName: string;
  systemQty: number;
  countedQty: number;
  diffQty: number;
  costFen: number;
  varianceFen: number;
}

export interface StockCheckSheetDto {
  id: number;
  checkNo: string;
  note: string | null;
  itemCount: number;
  diffCount: number;
  varianceFen: number;
  createdAt: string;
  operator: { id: number; name: string };
  items?: StockCheckLineDto[];
}

export interface StockCheckResultDto {
  check: StockCheckSheetDto & { items: StockCheckLineDto[] };
  items: Array<{
    productId: number;
    productName: string;
    systemQty: number;
    countedQty: number;
    diffQty: number;
    costFen: number;
    varianceFen: number;
  }>;
  checked: number;
  adjusted: number;
}

export interface StockCheckPageDto {
  items: StockCheckSheetDto[];
  total: number;
  page: number;
  pageSize: number;
}

/** 库存总览（库存 / 成本 / 库存金额 / 安全库存） */
export function getInventory(
  query: InventoryQuery = {},
): Promise<InventoryPageDto> {
  return http.get('/inventory', {
    params: query,
  }) as unknown as Promise<InventoryPageDto>;
}

/** 手动入库（仅店长） */
export function stockIn(payload: StockInPayload): Promise<unknown> {
  return http.post('/inventory/in', payload) as unknown as Promise<unknown>;
}

/** 手动出库（仅店长） */
export function stockOut(payload: StockOutPayload): Promise<unknown> {
  return http.post('/inventory/out', payload) as unknown as Promise<unknown>;
}

/** 盘点调整（仅店长）：生成盘点差异单并调整库存 */
export function stockCheck(
  payload: StockCheckPayload,
): Promise<StockCheckResultDto> {
  return http.post(
    '/inventory/check',
    payload,
  ) as unknown as Promise<StockCheckResultDto>;
}

/** 盘点差异单列表 */
export function getStockChecks(
  page = 1,
  pageSize = 20,
): Promise<StockCheckPageDto> {
  return http.get('/inventory/checks', {
    params: { page, pageSize },
  }) as unknown as Promise<StockCheckPageDto>;
}

/** 盘点差异单明细 */
export function getStockCheck(id: number): Promise<StockCheckSheetDto> {
  return http.get(
    `/inventory/checks/${id}`,
  ) as unknown as Promise<StockCheckSheetDto>;
}

/** 库存流水 */
export function getStockLogs(
  query: StockLogQuery = {},
): Promise<StockLogPageDto> {
  return http.get('/inventory/logs', {
    params: query,
  }) as unknown as Promise<StockLogPageDto>;
}
