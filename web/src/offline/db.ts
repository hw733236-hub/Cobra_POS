import { openDB } from 'idb';
import type { DBSchema, IDBPDatabase } from 'idb';

import type { CatalogDto } from '@/api/catalog';
import type { CreateOrderPayload } from '@/api/orders';
import type { PayChannel, PaymentAccountDto } from '@/api/payment-accounts';

/** 离线订单明细快照：仅用于收银台 / 待传列表展示，金额以服务端重算为准 */
export interface OfflineOrderItem {
  productId: number;
  name: string;
  priceFen: number;
  qty: number;
}

export interface OfflineOrderSummary {
  items: OfflineOrderItem[];
  payableFen: number;
  payChannel: PayChannel;
}

export type PendingOrderStatus = 'pending' | 'failed';

/** 断网时落库的订单，clientOrderNo 同时是主键与服务端幂等键 */
export interface PendingOrderRecord {
  clientOrderNo: string;
  payload: CreateOrderPayload;
  summary: OfflineOrderSummary;
  ownerId: number | null;
  ownerName: string;
  createdAt: string;
  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  status: PendingOrderStatus;
  /**
   * 离线时先存在本机的收款凭证（JPEG data URL，已压缩）。
   * 补传时先上传图片拿到 URL，再随订单提交（PRD 4.14）。
   */
  proofDataUrl?: string;
}

export interface SnapshotResult<T> {
  data: T;
  updatedAt: string;
}

export interface PendingOrderCounts {
  pending: number;
  failed: number;
  total: number;
}

type SnapshotKey = 'catalog' | 'payment_accounts';

interface SnapshotRecord {
  key: SnapshotKey;
  data: unknown;
  updatedAt: string;
}

interface CobraOfflineDb extends DBSchema {
  snapshots: {
    key: SnapshotKey;
    value: SnapshotRecord;
  };
  pending_orders: {
    key: string;
    value: PendingOrderRecord;
    indexes: { 'by-created-at': string };
  };
}

const DB_NAME = 'cobra-pos-offline';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<CobraOfflineDb>> | null = null;

function getDb(): Promise<IDBPDatabase<CobraOfflineDb>> {
  if (!dbPromise) {
    dbPromise = openDB<CobraOfflineDb>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('snapshots')) {
          db.createObjectStore('snapshots', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('pending_orders')) {
          const store = db.createObjectStore('pending_orders', {
            keyPath: 'clientOrderNo',
          });
          store.createIndex('by-created-at', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
}

async function readSnapshot<T>(
  key: SnapshotKey,
): Promise<SnapshotResult<T> | null> {
  const row = await (await getDb()).get('snapshots', key);
  if (!row) {
    return null;
  }
  return { data: row.data as T, updatedAt: row.updatedAt };
}

async function writeSnapshot(
  key: SnapshotKey,
  data: unknown,
): Promise<void> {
  const db = await getDb();
  await db.put('snapshots', {
    key,
    data,
    updatedAt: new Date().toISOString(),
  });
}

export function saveCatalogSnapshot(
  catalog: CatalogDto,
): Promise<void> {
  return writeSnapshot('catalog', catalog);
}

export function readCatalogSnapshot(): Promise<SnapshotResult<CatalogDto> | null> {
  return readSnapshot<CatalogDto>('catalog');
}

export function savePaymentAccountsSnapshot(
  accounts: PaymentAccountDto[],
): Promise<void> {
  return writeSnapshot('payment_accounts', accounts);
}

export function readPaymentAccountsSnapshot(): Promise<
  SnapshotResult<PaymentAccountDto[]> | null
> {
  return readSnapshot<PaymentAccountDto[]>('payment_accounts');
}

export async function enqueueOrder(
  record: PendingOrderRecord,
): Promise<void> {
  await (await getDb()).put('pending_orders', record);
}

export function getPendingOrder(
  clientOrderNo: string,
): Promise<PendingOrderRecord | undefined> {
  return getDb().then((db) => db.get('pending_orders', clientOrderNo));
}

export async function listPendingOrders(): Promise<PendingOrderRecord[]> {
  const db = await getDb();
  return db.getAllFromIndex('pending_orders', 'by-created-at');
}

export async function updatePendingOrder(
  record: PendingOrderRecord,
): Promise<void> {
  await (await getDb()).put('pending_orders', record);
}

export async function removePendingOrder(
  clientOrderNo: string,
): Promise<void> {
  await (await getDb()).delete('pending_orders', clientOrderNo);
}

export async function countPendingOrders(): Promise<PendingOrderCounts> {
  const records = await listPendingOrders();
  const pending = records.filter((record) => record.status === 'pending').length;
  const failed = records.filter((record) => record.status === 'failed').length;
  return { pending, failed, total: records.length };
}

/** 仅测试使用：关闭连接并删除整个离线库 */
export async function resetOfflineDbForTests(): Promise<void> {
  if (dbPromise) {
    const db = await dbPromise;
    db.close();
    dbPromise = null;
  }
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => resolve();
  });
}
