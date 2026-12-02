import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import {
  countPendingOrders,
  enqueueOrder,
  listPendingOrders,
  readCatalogSnapshot,
  readPaymentAccountsSnapshot,
  removePendingOrder,
  resetOfflineDbForTests,
  saveCatalogSnapshot,
  savePaymentAccountsSnapshot,
  updatePendingOrder,
} from '../db';
import type { PendingOrderRecord } from '../db';
import type { CatalogDto } from '@/api/catalog';
import type { PaymentAccountDto } from '@/api/payment-accounts';

function makeRecord(
  clientOrderNo: string,
  createdAt: string,
  overrides: Partial<PendingOrderRecord> = {},
): PendingOrderRecord {
  return {
    clientOrderNo,
    payload: {
      clientOrderNo,
      items: [{ productId: 1, qty: 2 }],
      payChannel: 'cash',
    },
    summary: {
      items: [{ productId: 1, name: 'Coffee', priceFen: 5000, qty: 2 }],
      payableFen: 10000,
      payChannel: 'cash',
    },
    ownerId: 1,
    ownerName: 'Zhang Wei',
    createdAt,
    attempts: 0,
    lastError: null,
    lastAttemptAt: null,
    status: 'pending',
    ...overrides,
  };
}

beforeEach(async () => {
  await resetOfflineDbForTests();
});

afterEach(async () => {
  await resetOfflineDbForTests();
});

describe('offline queue', () => {
  it('stores orders in creation order and counts statuses', async () => {
    await enqueueOrder(makeRecord('b', '2026-12-02T10:01:00.000Z'));
    await enqueueOrder(makeRecord('a', '2026-12-02T10:00:00.000Z'));

    const records = await listPendingOrders();
    expect(records.map((record) => record.clientOrderNo)).toEqual(['a', 'b']);
    expect(await countPendingOrders()).toEqual({
      pending: 2,
      failed: 0,
      total: 2,
    });
  });

  it('marks a failed order and keeps the queue durable', async () => {
    const record = makeRecord('a', '2026-12-02T10:00:00.000Z');
    await enqueueOrder(record);
    await updatePendingOrder({
      ...record,
      status: 'failed',
      lastError: 'Stock is insufficient',
      attempts: 1,
    });

    expect(await countPendingOrders()).toEqual({
      pending: 0,
      failed: 1,
      total: 1,
    });

    await removePendingOrder('a');
    expect(await listPendingOrders()).toEqual([]);
  });
});

describe('offline snapshots', () => {
  it('round-trips the catalog snapshot', async () => {
    const catalog: CatalogDto = {
      categories: [{ id: 1, name: 'Drinks', sort: 1, status: true }],
      products: [],
    };
    await saveCatalogSnapshot(catalog);

    const snapshot = await readCatalogSnapshot();
    expect(snapshot?.data).toEqual(catalog);
    expect(snapshot?.updatedAt).toBeTruthy();
  });

  it('round-trips the payment account snapshot', async () => {
    const accounts: PaymentAccountDto[] = [
      { channel: 'cash', merchantNo: null, qrCodeUrl: null, enabled: true },
    ];
    await savePaymentAccountsSnapshot(accounts);

    const snapshot = await readPaymentAccountsSnapshot();
    expect(snapshot?.data).toEqual(accounts);
  });
});
