import { describe, expect, it } from 'vitest';

import type { OrderDto } from '@/api/orders';
import type { PendingOrderRecord } from '../db';
import { runSync } from '../sync';
import type { SyncDependencies } from '../sync';

function makeRecord(
  clientOrderNo: string,
  createdAt: string,
  overrides: Partial<PendingOrderRecord> = {},
): PendingOrderRecord {
  return {
    clientOrderNo,
    payload: {
      clientOrderNo,
      items: [{ productId: 1, qty: 1 }],
      payChannel: 'cash',
    },
    summary: {
      items: [{ productId: 1, name: 'Coffee', priceFen: 5000, qty: 1 }],
      payableFen: 5000,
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

function httpError(status: number, message: string): Error {
  const error = new Error(message);
  (error as Error & { status: number }).status = status;
  return error;
}

interface Harness {
  deps: SyncDependencies;
  store: Map<string, PendingOrderRecord>;
  submitted: string[];
}

function createHarness(
  records: PendingOrderRecord[],
  submit: (clientOrderNo: string) => Promise<unknown>,
  overrides: Partial<SyncDependencies> = {},
): Harness {
  const store = new Map(records.map((record) => [record.clientOrderNo, record]));
  const submitted: string[] = [];
  const deps: SyncDependencies = {
    list: async () =>
      [...store.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt)),
    submit: async (payload) => {
      submitted.push(payload.clientOrderNo);
      return submit(payload.clientOrderNo);
    },
    remove: async (clientOrderNo) => {
      store.delete(clientOrderNo);
    },
    update: async (record) => {
      store.set(record.clientOrderNo, record);
    },
    isOnline: () => true,
    hasToken: () => true,
    now: () => '2026-12-02T10:00:00.000Z',
    ...overrides,
  };
  return { deps, store, submitted };
}

describe('runSync', () => {
  it('uploads pending orders and leaves failed ones alone by default', async () => {
    const records = [
      makeRecord('p1', '2026-12-02T09:00:00.000Z'),
      makeRecord('f1', '2026-12-02T09:01:00.000Z', { status: 'failed' }),
    ];
    const harness = createHarness(records, async () => undefined);

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(1);
    expect(result.remaining).toBe(1);
    expect(harness.submitted).toEqual(['p1']);
    expect(harness.store.has('f1')).toBe(true);
  });

  it('returns the server order for automatic receipt printing', async () => {
    const record = makeRecord('p1', '2026-12-02T09:00:00.000Z');
    const order: OrderDto = {
      id: 101,
      orderNo: 'SO202612020101',
      userId: 1,
      shiftId: 7,
      subtotalFen: 5000,
      discountFen: 0,
      payableFen: 5000,
      payChannel: 'cash',
      proofUrl: null,
      status: 'completed',
      clientOrderNo: 'p1',
      createdAt: '2026-12-02T09:00:00.000Z',
      syncedAt: null,
      user: { id: 1, name: 'Zhang Wei' },
      items: [
        {
          id: 1,
          productId: 1,
          name: 'Coffee',
          priceFen: 5000,
          qty: 1,
          amountFen: 5000,
        },
      ],
    };
    const harness = createHarness([record], async () => order);

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(1);
    expect(result.syncedOrders).toHaveLength(1);
    expect(result.syncedOrders[0].orderNo).toBe('SO202612020101');
  });

  it('uploads the proof saved on the device before submitting the order', async () => {
    const record = makeRecord('p1', '2026-12-02T09:00:00.000Z', {
      proofDataUrl: 'data:image/jpeg;base64,AAAA',
      payload: {
        clientOrderNo: 'p1',
        items: [{ productId: 1, qty: 1 }],
        payChannel: 'kpay',
      },
    });
    const uploaded: string[] = [];
    const payloads: { clientOrderNo: string; proofUrl?: string }[] = [];
    const harness = createHarness([record], async () => undefined, {
      uploadProof: async (dataUrl) => {
        uploaded.push(dataUrl);
        return '/uploads/offline-proof.jpg';
      },
      submit: async (payload) => {
        payloads.push(payload);
        return undefined;
      },
    });

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(1);
    expect(uploaded).toEqual(['data:image/jpeg;base64,AAAA']);
    expect(payloads[0].proofUrl).toBe('/uploads/offline-proof.jpg');
    expect(harness.store.size).toBe(0);
  });

  it('keeps the order pending when the proof upload fails on the network', async () => {
    const record = makeRecord('p1', '2026-12-02T09:00:00.000Z', {
      proofDataUrl: 'data:image/jpeg;base64,AAAA',
    });
    const harness = createHarness([record], async () => undefined, {
      uploadProof: async () => {
        throw new Error('Network Error');
      },
    });

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(0);
    expect(result.stopReason).toBe('network');
    expect(harness.store.has('p1')).toBe(true);
    expect(harness.submitted).toEqual([]);
  });

  it('retries failed orders when includeFailed is set', async () => {
    const records = [
      makeRecord('p1', '2026-12-02T09:00:00.000Z'),
      makeRecord('f1', '2026-12-02T09:01:00.000Z', { status: 'failed' }),
    ];
    const harness = createHarness(records, async () => undefined);

    const result = await runSync(harness.deps, { includeFailed: true });

    expect(result.synced).toBe(2);
    expect(harness.store.size).toBe(0);
  });

  it('marks a 400 response as failed and continues with the next order', async () => {
    const records = [
      makeRecord('bad', '2026-12-02T09:00:00.000Z'),
      makeRecord('good', '2026-12-02T09:01:00.000Z'),
    ];
    const harness = createHarness(records, async (clientOrderNo) => {
      if (clientOrderNo === 'bad') {
        throw httpError(400, 'Stock is insufficient');
      }
    });

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(1);
    expect(result.failed).toBe(1);
    expect(result.remaining).toBe(1);
    expect(result.stopReason).toBeNull();
    expect(harness.store.get('bad')?.status).toBe('failed');
    expect(harness.store.get('bad')?.lastError).toBe('Stock is insufficient');
    expect(harness.submitted).toEqual(['bad', 'good']);
  });

  it('stops on a network error and keeps orders queued', async () => {
    const records = [
      makeRecord('a', '2026-12-02T09:00:00.000Z'),
      makeRecord('b', '2026-12-02T09:01:00.000Z'),
    ];
    const harness = createHarness(records, async () => {
      throw new Error('Network Error');
    });

    const result = await runSync(harness.deps);

    expect(result.synced).toBe(0);
    expect(result.stopReason).toBe('network');
    expect(result.lastError).toBe('Network Error');
    expect(harness.store.size).toBe(2);
    expect(harness.store.get('a')?.attempts).toBe(1);
    expect(harness.store.get('b')?.attempts).toBe(0);
  });

  it('stops on 401 and waits for a new login', async () => {
    const records = [makeRecord('a', '2026-12-02T09:00:00.000Z')];
    const harness = createHarness(records, async () => {
      throw httpError(401, 'Unauthorized');
    });

    const result = await runSync(harness.deps);

    expect(result.stopReason).toBe('auth');
    expect(result.synced).toBe(0);
    expect(harness.store.get('a')?.status).toBe('pending');
    expect(harness.store.get('a')?.attempts).toBe(1);
  });

  it('only syncs orders owned by the signed-in cashier', async () => {
    const records = [
      makeRecord('mine', '2026-12-02T09:00:00.000Z', { ownerId: 1 }),
      makeRecord('other', '2026-12-02T09:01:00.000Z', { ownerId: 2 }),
    ];
    const harness = createHarness(records, async () => undefined);

    const result = await runSync(harness.deps, { ownerId: 1 });

    expect(result.synced).toBe(1);
    expect(result.remaining).toBe(1);
    expect(harness.store.has('other')).toBe(true);
  });

  it('does nothing when offline or without a token', async () => {
    const harness = createHarness(
      [makeRecord('a', '2026-12-02T09:00:00.000Z')],
      async () => undefined,
      { isOnline: () => false },
    );

    const result = await runSync(harness.deps);
    expect(result.stopReason).toBe('offline');
    expect(harness.submitted).toEqual([]);

    const noToken = createHarness(
      [makeRecord('a', '2026-12-02T09:00:00.000Z')],
      async () => undefined,
      { hasToken: () => false },
    );
    const tokenResult = await runSync(noToken.deps);
    expect(tokenResult.stopReason).toBe('auth');
    expect(noToken.submitted).toEqual([]);
  });

  it('retries only the requested order', async () => {
    const records = [
      makeRecord('a', '2026-12-02T09:00:00.000Z'),
      makeRecord('b', '2026-12-02T09:01:00.000Z'),
    ];
    const harness = createHarness(records, async () => undefined);

    const result = await runSync(harness.deps, { clientOrderNo: 'b' });

    expect(result.synced).toBe(1);
    expect(harness.submitted).toEqual(['b']);
    expect(harness.store.has('a')).toBe(true);
  });
});
