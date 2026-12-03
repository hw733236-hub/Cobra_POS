import { Prisma } from '@prisma/client';

/** 库存行锁定后返回的最小字段集（SELECT ... FOR UPDATE） */
export interface LockedProduct {
  id: number;
  stock: number;
  cost_fen: number;
}

/**
 * 在事务内以行锁读取商品库存，防止并发超卖。
 * 必须在 `prisma.$transaction(async (tx) => ...)` 中调用。
 */
export async function lockProduct(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<LockedProduct | undefined> {
  const rows = await tx.$queryRaw<LockedProduct[]>(
    Prisma.sql`SELECT id, stock, cost_fen FROM product WHERE id = ${id} FOR UPDATE`,
  );
  return rows[0];
}

/**
 * 在事务内锁定订单行，串行化同一订单的退款请求。
 * 必须在 `prisma.$transaction(async (tx) => ...)` 中调用。
 */
export async function lockOrder(
  tx: Prisma.TransactionClient,
  id: number,
): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ id: number }>>(
    Prisma.sql`SELECT id FROM \`order\` WHERE id = ${id} FOR UPDATE`,
  );
  return rows.length > 0;
}
