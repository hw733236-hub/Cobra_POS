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

/** 收银台本地搜索：支持商品名、条码与商品编号（可带 # 前缀）。 */
export function matchesProductKeyword(
  product: Pick<ProductDto, 'id' | 'name' | 'barcode'>,
  keyword: string,
): boolean {
  const kw = keyword.trim().toLowerCase();
  if (!kw) {
    return true;
  }
  if (product.name.toLowerCase().includes(kw)) {
    return true;
  }
  if (product.barcode?.toLowerCase().includes(kw)) {
    return true;
  }
  const productNo = String(product.id);
  const code = kw.startsWith('#') ? kw.slice(1) : kw;
  return code === productNo;
}
