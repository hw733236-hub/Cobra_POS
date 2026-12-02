import { describe, expect, it } from 'vitest';

import {
  isProductSoldOut,
  matchesProductKeyword,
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

  it('matches products by name, barcode or product number', () => {
    const product = { id: 12, name: 'Caffe Latte', barcode: '9000000000022' };
    expect(matchesProductKeyword(product, 'latte')).toBe(true);
    expect(matchesProductKeyword(product, '9000000')).toBe(true);
    expect(matchesProductKeyword(product, '12')).toBe(true);
    expect(matchesProductKeyword(product, '#12')).toBe(true);
    expect(matchesProductKeyword(product, '1')).toBe(false);
    expect(matchesProductKeyword(product, '')).toBe(true);
  });
});
