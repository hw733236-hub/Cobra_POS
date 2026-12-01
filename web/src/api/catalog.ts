import http from './http';
import type { CategoryDto } from './categories';
import type { ProductDto } from './products';

export interface CatalogDto {
  categories: CategoryDto[];
  products: ProductDto[];
}

/** 收银台预加载：启用分类 + 在售商品 */
export function getCatalog(): Promise<CatalogDto> {
  return http.get('/catalog') as unknown as Promise<CatalogDto>;
}
