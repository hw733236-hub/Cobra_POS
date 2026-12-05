import { defineStore } from 'pinia';

import {
  createHeldOrder,
  HELD_STORAGE_KEY,
  parseHeldOrders,
} from '@/utils/held';
import type { HeldOrder } from '@/utils/held';

export interface CartItem {
  productId: number;
  name: string;
  priceFen: number;
  qty: number;
}

interface CartState {
  items: CartItem[];
  /** 挂单暂存（持久化在 localStorage，刷新或退出后仍在） */
  held: HeldOrder[];
}

function readHeld(): HeldOrder[] {
  if (typeof localStorage === 'undefined') {
    return [];
  }
  return parseHeldOrders(localStorage.getItem(HELD_STORAGE_KEY));
}

function writeHeld(held: HeldOrder[]): void {
  if (typeof localStorage === 'undefined') {
    return;
  }
  try {
    localStorage.setItem(HELD_STORAGE_KEY, JSON.stringify(held));
  } catch {
    // 存储不可用（隐私模式 / 配额满）时挂单仅在本次会话内有效
  }
}

/**
 * Checkout cart skeleton. Amounts are stored in fen (integer cents) to avoid
 * floating point rounding issues.
 */
export const useCartStore = defineStore('cart', {
  state: (): CartState => ({
    items: [],
    held: readHeld(),
  }),
  getters: {
    count: (state): number =>
      state.items.reduce((total, item) => total + item.qty, 0),
    subtotalFen: (state): number =>
      state.items.reduce((total, item) => total + item.priceFen * item.qty, 0),
    heldCount: (state): number => state.held.length,
    /** 最近挂单排在最前 */
    heldSorted: (state): HeldOrder[] =>
      [...state.held].sort((a, b) => b.heldAt - a.heldAt),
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
    /** 把当前购物车挂起，返回新挂单（空车返回 null） */
    holdSale(): HeldOrder | null {
      if (this.items.length === 0) {
        return null;
      }
      const held = createHeldOrder(this.items);
      this.held.push(held);
      this.items = [];
      writeHeld(this.held);
      return held;
    },
    /** 恢复挂单；若当前购物车非空先自动挂起，避免丢单 */
    resumeHeld(id: string): HeldOrder | null {
      const index = this.held.findIndex((entry) => entry.id === id);
      if (index === -1) {
        return null;
      }
      const [held] = this.held.splice(index, 1);
      const items = held.items.map((item) => ({ ...item }));
      if (this.items.length > 0) {
        this.held.push(createHeldOrder(this.items));
      }
      this.items = items;
      writeHeld(this.held);
      return held;
    },
    discardHeld(id: string) {
      this.held = this.held.filter((entry) => entry.id !== id);
      writeHeld(this.held);
    },
  },
});