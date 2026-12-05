import { describe, expect, it } from 'vitest';

import {
  createHeldOrder,
  heldSummary,
  heldTimeLabel,
  parseHeldOrders,
} from '@/utils/held';

describe('held orders', () => {
  it('summarises items into count and total fen', () => {
    const summary = heldSummary([
      { productId: 1, name: 'Americano', priceFen: 3500, qty: 2 },
      { productId: 2, name: 'Latte', priceFen: 4200, qty: 1 },
    ]);
    expect(summary).toEqual({ count: 3, totalFen: 11200 });
  });

  it('snapshots the cart so later edits do not leak into the held order', () => {
    const items = [{ productId: 1, name: 'Americano', priceFen: 3500, qty: 1 }];
    const held = createHeldOrder(items, 1_700_000_000_000, 'h1');
    items[0].qty = 9;
    expect(held.id).toBe('h1');
    expect(held.count).toBe(1);
    expect(held.totalFen).toBe(3500);
    expect(held.items[0].qty).toBe(1);
  });

  it('drops corrupt or empty persisted entries', () => {
    expect(parseHeldOrders(null)).toEqual([]);
    expect(parseHeldOrders('not json')).toEqual([]);
    expect(parseHeldOrders('{"a":1}')).toEqual([]);
    const raw = JSON.stringify([
      { id: 'ok', heldAt: 1, items: [{ productId: 1, name: 'A', priceFen: 100, qty: 2 }] },
      { id: 'empty', heldAt: 2, items: [] },
      { heldAt: 3, items: [] },
    ]);
    const parsed = parseHeldOrders(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]).toMatchObject({ id: 'ok', count: 2, totalFen: 200 });
  });

  it('labels today with the time and older days with the date', () => {
    const now = new Date(2026, 11, 5, 15, 0).getTime();
    const today = new Date(2026, 11, 5, 9, 5).getTime();
    const older = new Date(2026, 11, 3, 18, 40).getTime();
    expect(heldTimeLabel(today, now)).toBe('Today 09:05');
    expect(heldTimeLabel(older, now)).toContain('18:40');
    expect(heldTimeLabel(older, now)).toContain('03');
  });
});