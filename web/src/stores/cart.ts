import { defineStore } from 'pinia';

export interface CartItem {
  productId: number;
  name: string;
  priceFen: number;
  qty: number;
}

interface CartState {
  items: CartItem[];
}

/**
 * Checkout cart skeleton. Amounts are stored in fen (integer cents) to avoid
 * floating point rounding issues.
 */
export const useCartStore = defineStore('cart', {
  state: (): CartState => ({
    items: [],
  }),
  getters: {
    count: (state): number =>
      state.items.reduce((total, item) => total + item.qty, 0),
    subtotalFen: (state): number =>
      state.items.reduce((total, item) => total + item.priceFen * item.qty, 0),
  },
  actions: {
    add(
      product: { productId: number; name: string; priceFen: number },
      qty = 1,
    ) {
      const existing = this.items.find(
        (item) => item.productId === product.productId,
      );
      if (existing) {
        existing.qty += qty;
        return;
      }
      this.items.push({ ...product, qty });
    },
    remove(productId: number) {
      const index = this.items.findIndex(
        (item) => item.productId === productId,
      );
      if (index !== -1) {
        this.items.splice(index, 1);
      }
    },
    clear() {
      this.items = [];
    },
  },
});
