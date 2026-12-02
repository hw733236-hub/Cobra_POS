import http from './http';

export interface SupplierDto {
  id: number;
  name: string;
  contact: string | null;
  phone: string | null;
  address: string | null;
  note: string | null;
  status: boolean;
}

export interface SupplierPageDto {
  items: SupplierDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface SupplierQuery {
  page?: number;
  pageSize?: number;
  keyword?: string;
  status?: boolean;
}

export interface SupplierPayload {
  name?: string;
  contact?: string;
  phone?: string;
  address?: string;
  note?: string;
  status?: boolean;
}

export function listSuppliers(
  query: SupplierQuery = {},
): Promise<SupplierPageDto> {
  return http.get('/suppliers', {
    params: query,
  }) as unknown as Promise<SupplierPageDto>;
}

export function createSupplier(payload: SupplierPayload): Promise<SupplierDto> {
  return http.post('/suppliers', payload) as unknown as Promise<SupplierDto>;
}

/** 编辑供应商，同时用于启用 / 停用（status） */
export function updateSupplier(
  id: number,
  payload: SupplierPayload,
): Promise<SupplierDto> {
  return http.patch(
    `/suppliers/${id}`,
    payload,
  ) as unknown as Promise<SupplierDto>;
}
