import { describe, expect, it } from 'vitest';

import {
  isProductSoldOut,
  productCategoryName,
  productStockLabel,
} from '@/utils/product';

describe('product card helpers', () => {
  it('reports sold out only when stock is zero or negative', () => {
    expect(isProductSoldOut({ stock: 12 })).toBe(false);
    expect(isProductSoldOut({ stock: 0 })).toBe(true);
    expect(isProductSoldOut({ stock: -3 })).toBe(true);
  });

  it('prefers the product category and otherwise looks up the catalog', () => {
    expect(
      productCategoryName({ category: { id: 1, name: 'Coffee' }, categoryId: 1 }),
    ).toBe('Coffee');
    expect(
      productCategoryName(
        { category: null, categoryId: 3 },
        [
          { id: 1, name: 'Coffee' },
          { id: 3, name: 'Drinks' },
        ],
      ),
    ).toBe('Drinks');
    expect(productCategoryName({ category: null, categoryId: null })).toBe(
      'Uncategorized',
    );
  });

  it('formats the stock line for the product detail sheet', () => {
    expect(productStockLabel({ stock: 127 })).toBe('127 in stock');
    expect(productStockLabel({ stock: 0 })).toBe('Sold out');
  });
});
