import http from './http';

export interface CategoryDto {
  id: number;
  name: string;
  sort: number;
  status: boolean;
}

export interface CategoryPayload {
  name?: string;
  sort?: number;
  status?: boolean;
}

/** 分类列表（按 sort 升序） */
export function listCategories(): Promise<CategoryDto[]> {
  return http.get('/categories') as unknown as Promise<CategoryDto[]>;
}

export function createCategory(payload: CategoryPayload): Promise<CategoryDto> {
  return http.post('/categories', payload) as unknown as Promise<CategoryDto>;
}

export function updateCategory(
  id: number,
  payload: CategoryPayload,
): Promise<CategoryDto> {
  return http.patch(
    `/categories/${id}`,
    payload,
  ) as unknown as Promise<CategoryDto>;
}

export function removeCategory(id: number): Promise<{ deleted: true }> {
  return http.delete(
    `/categories/${id}`,
  ) as unknown as Promise<{ deleted: true }>;
}
