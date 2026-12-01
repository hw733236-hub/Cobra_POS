import http from './http';

export interface ProductDto {
  id: number;
  name: string;
  categoryId: number | null;
  priceFen: number;
  costFen: number;
  stock: number;
  safetyStock: number;
  unit: string | null;
  barcode: string | null;
  imageUrl: string;
  onSale: boolean;
  createdAt: string;
  updatedAt: string;
  category: { id: number; name: string } | null;
}

export interface ProductPageDto {
  items: ProductDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ProductQuery {
  page?: number;
  pageSize?: number;
  categoryId?: number;
  keyword?: string;
  onSale?: boolean;
}

export interface ProductPayload {
  name?: string;
  categoryId?: number;
  priceFen?: number;
  costFen?: number;
  stock?: number;
  safetyStock?: number;
  unit?: string;
  barcode?: string;
  imageUrl?: string;
  onSale?: boolean;
}

export function listProducts(query: ProductQuery = {}): Promise<ProductPageDto> {
  return http.get('/products', {
    params: query,
  }) as unknown as Promise<ProductPageDto>;
}

export function getProduct(id: number): Promise<ProductDto> {
  return http.get(`/products/${id}`) as unknown as Promise<ProductDto>;
}

/** 扫码定位：按条码精确查找 */
export function getProductByBarcode(code: string): Promise<ProductDto> {
  return http.get(
    `/products/barcode/${encodeURIComponent(code)}`,
  ) as unknown as Promise<ProductDto>;
}

export function createProduct(payload: ProductPayload): Promise<ProductDto> {
  return http.post('/products', payload) as unknown as Promise<ProductDto>;
}

export function updateProduct(
  id: number,
  payload: ProductPayload,
): Promise<ProductDto> {
  return http.patch(
    `/products/${id}`,
    payload,
  ) as unknown as Promise<ProductDto>;
}

/** 下架商品（软删除） */
export function removeProduct(id: number): Promise<ProductDto> {
  return http.delete(`/products/${id}`) as unknown as Promise<ProductDto>;
}
