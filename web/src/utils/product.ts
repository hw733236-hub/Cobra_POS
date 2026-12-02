import type { CategoryDto } from '@/api/categories';
import type { ProductDto } from '@/api/products';

export function isProductSoldOut(product: Pick<ProductDto, 'stock'>): boolean {
  return product.stock <= 0;
}

export function productCategoryName(
  product: Pick<ProductDto, 'category' | 'categoryId'>,
  categories: Pick<CategoryDto, 'id' | 'name'>[] = [],
): string {
  return (
    product.category?.name ??
    categories.find((category) => category.id === product.categoryId)?.name ??
    'Uncategorized'
  );
}

export function productStockLabel(product: Pick<ProductDto, 'stock'>): string {
  return isProductSoldOut(product) ? 'Sold out' : `${product.stock} in stock`;
}
