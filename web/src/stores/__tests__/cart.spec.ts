import { createPinia, setActivePinia } from 'pinia';
import { beforeEach, describe, expect, it } from 'vitest';

import { useCartStore } from '@/stores/cart';
import { HELD_STORAGE_KEY, parseHeldOrders } from '@/utils/held';

/** Node 环境没有 localStorage，用内存实现代替 */
function installStorage(): Map<string, string> {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: {
      getItem: (key: string) => store.get(key) ?? null,
      setItem: (key: string, value: string) => {
        store.set(key, value);
      },
      removeItem: (key: string) => {
        store.delete(key);
      },
      clear: () => store.clear(),
    },
  });
  return store;
}

describe('cart hold / resume', () => {
  let storage: Map<string, string>;

  beforeEach(() => {
    storage = installStorage();
    setActivePinia(createPinia());
  });

  it('parks the cart and persists it', () => {
    const cart = useCartStore();
    cart.add({ productId: 1, name: 'Americano', priceFen: 3500 }, 2);
    const held = cart.holdSale();

    expect(held?.count).toBe(2);
    expect(held?.totalFen).toBe(7000);
    expect(cart.items).toHaveLength(0);
    expect(cart.heldCount).toBe(1);
    expect(parseHeldOrders(storage.get(HELD_STORAGE_KEY) ?? null)).toHaveLength(
      1,
    );
  });

  it('restores held items and keeps the cart editable', () => {
    const cart = useCartStore();
    cart.add({ productId: 1, name: 'Americano', priceFen: 3500 });
    const held = cart.holdSale();
    expect(held).not.toBeNull();

    const resumed = cart.resumeHeld(held!.id);
    expect(resumed?.id).toBe(held!.id);
    expect(cart.count).toBe(1);
    expect(cart.subtotalFen).toBe(3500);
    expect(cart.heldCount).toBe(0);

    cart.add({ productId: 1, name: 'Americano', priceFen: 3500 }, 2);
    expect(cart.count).toBe(3);
  });

  it('holds the current cart before restoring another one', () => {
    const cart = useCartStore();
    cart.add({ productId: 1, name: 'Americano', priceFen: 3500 });
    const first = cart.holdSale()!;
    cart.add({ productId: 2, name: 'Latte', priceFen: 4200 });

    cart.resumeHeld(first.id);
    expect(cart.items.map((item) => item.productId)).toEqual([1]);
    expect(cart.heldCount).toBe(1);
    expect(cart.held[0].items[0].productId).toBe(2);
  });

  it('drops a held sale on discard', () => {
    const cart = useCartStore();
    cart.add({ productId: 1, name: 'Americano', priceFen: 3500 });
    const held = cart.holdSale()!;
    cart.discardHeld(held.id);
    expect(cart.heldCount).toBe(0);
    expect(parseHeldOrders(storage.get(HELD_STORAGE_KEY) ?? null)).toEqual([]);
  });
});