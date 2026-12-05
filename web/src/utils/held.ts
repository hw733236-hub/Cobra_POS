import type { CartItem } from '@/stores/cart';

/** 一张挂单的快照（数量与金额在挂单时冻结，恢复后仍可继续编辑） */
export interface HeldOrder {
  id: string;
  heldAt: number;
  items: CartItem[];
  count: number;
  totalFen: number;
}

export const HELD_STORAGE_KEY = 'cobra_pos_held_orders';

export function heldSummary(items: CartItem[]): {
  count: number;
  totalFen: number;
} {
  return items.reduce(
    (acc, item) => ({
      count: acc.count + item.qty,
      totalFen: acc.totalFen + item.priceFen * item.qty,
    }),
    { count: 0, totalFen: 0 },
  );
}

export function createHeldOrder(
  items: CartItem[],
  heldAt = Date.now(),
  id?: string,
): HeldOrder {
  const snapshot = items.map((item) => ({ ...item }));
  const { count, totalFen } = heldSummary(snapshot);
  return {
    id: id ?? `${heldAt}-${Math.random().toString(36).slice(2, 8)}`,
    heldAt,
    items: snapshot,
    count,
    totalFen,
  };
}

/** 读取持久化的挂单列表，脏数据一律丢弃 */
export function parseHeldOrders(raw: string | null): HeldOrder[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed
      .filter((entry): entry is HeldOrder => {
        if (!entry || typeof entry !== 'object') {
          return false;
        }
        const candidate = entry as HeldOrder;
        return (
          typeof candidate.id === 'string' &&
          typeof candidate.heldAt === 'number' &&
          Array.isArray(candidate.items) &&
          candidate.items.length > 0 &&
          candidate.items.every(
            (item) =>
              typeof item?.productId === 'number' &&
              typeof item?.name === 'string' &&
              typeof item?.priceFen === 'number' &&
              typeof item?.qty === 'number' &&
              item.qty > 0,
          )
        );
      })
      .map((entry) => {
        const { count, totalFen } = heldSummary(entry.items);
        return { ...entry, count, totalFen };
      });
  } catch {
    return [];
  }
}

/** 列表里的时间标签：同一天显示 HH:MM，否则显示 DD Mon HH:MM */
export function heldTimeLabel(heldAt: number, now = Date.now()): string {
  const date = new Date(heldAt);
  const current = new Date(now);
  const time = date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
  });
  const sameDay =
    date.getFullYear() === current.getFullYear() &&
    date.getMonth() === current.getMonth() &&
    date.getDate() === current.getDate();
  if (sameDay) {
    return `Today ${time}`;
  }
  const day = date.toLocaleDateString('en-GB', {
    day: '2-digit',
    month: 'short',
  });
  return `${day} ${time}`;
}