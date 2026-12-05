import { createOrder } from '@/api/orders';
import type { CreateOrderPayload, OrderDto } from '@/api/orders';
import { uploadImage } from '@/api/uploads';
import { dataUrlToFile } from '@/utils/imageUpload';
import { readToken } from '@/utils/storage';
import {
  listPendingOrders,
  removePendingOrder,
  updatePendingOrder,
} from './db';
import type { PendingOrderRecord } from './db';
import { errorMessage, getHttpStatus } from './errors';

export type SyncStopReason = 'offline' | 'auth' | 'network' | null;

export interface SyncResult {
  synced: number;
  failed: number;
  remaining: number;
  stopReason: SyncStopReason;
  lastError: string | null;
  /** 服务端返回的已补传订单，供自动补打小票使用 */
  syncedOrders: OrderDto[];
}

export interface SyncDependencies {
  list: () => Promise<PendingOrderRecord[]>;
  submit: (payload: CreateOrderPayload) => Promise<unknown>;
  remove: (clientOrderNo: string) => Promise<void>;
  update: (record: PendingOrderRecord) => Promise<void>;
  isOnline: () => boolean;
  hasToken: () => boolean;
  now: () => string;
  /** 上传离线暂存的收款凭证（data URL），返回可访问 URL */
  uploadProof?: (dataUrl: string) => Promise<string>;
}

export interface SyncOptions {
  /** 重试失败项时为 true；默认仅补传 pending */
  includeFailed?: boolean;
  /** 仅重试指定订单 */
  clientOrderNo?: string;
  /** 按归属人过滤：未登录用户无法确认身份，不参与自动补传 */
  ownerId?: number | null;
}

export const defaultSyncDependencies: SyncDependencies = {
  list: listPendingOrders,
  submit: (payload) => createOrder(payload),
  remove: removePendingOrder,
  update: updatePendingOrder,
  isOnline: () =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  hasToken: () => readToken() !== null,
  now: () => new Date().toISOString(),
  uploadProof: async (dataUrl) => {
    const result = await uploadImage(dataUrlToFile(dataUrl));
    return result.url;
  },
};

function emptyResult(stopReason: SyncStopReason): SyncResult {
  return {
    synced: 0,
    failed: 0,
    remaining: 0,
    stopReason,
    lastError: null,
    syncedOrders: [],
  };
}

/**
 * 逐条补传待处理订单：
 * - 2xx（含幂等返回的既有订单）视为成功并出队
 * - 4xx 业务失败标记 failed，继续处理下一条
 * - 401 立即停止，等待重新登录
 * - 网络中断 / 5xx 保留 pending 并停止本轮，避免空转
 */
export async function runSync(
  deps: SyncDependencies,
  options: SyncOptions = {},
): Promise<SyncResult> {
  if (!deps.isOnline()) {
    return emptyResult('offline');
  }
  if (!deps.hasToken()) {
    return emptyResult('auth');
  }

  const records = await deps.list();
  const targets = records.filter((record) => {
    if (options.clientOrderNo && record.clientOrderNo !== options.clientOrderNo) {
      return false;
    }
    if (!options.includeFailed && record.status === 'failed') {
      return false;
    }
    if (options.ownerId !== undefined && record.ownerId !== options.ownerId) {
      return false;
    }
    return true;
  });

  let synced = 0;
  let failed = 0;
  let stopReason: SyncStopReason = null;
  let lastError: string | null = null;
  const syncedOrders: OrderDto[] = [];

  for (const record of targets) {
    const attempted: PendingOrderRecord = {
      ...record,
      attempts: record.attempts + 1,
      lastAttemptAt: deps.now(),
    };

    try {
      // 离线时暂存在本机的收款凭证：先上传取 URL，再随订单提交
      let payload = record.payload;
      if (record.proofDataUrl && !payload.proofUrl && deps.uploadProof) {
        const proofUrl = await deps.uploadProof(record.proofDataUrl);
        payload = { ...payload, proofUrl };
      }
      const submitted = await deps.submit(payload);
      await deps.remove(record.clientOrderNo);
      synced += 1;
      if (isOrderResponse(submitted)) {
        syncedOrders.push(submitted);
      }
    } catch (error) {
      const status = getHttpStatus(error);
      const message = errorMessage(error);
      lastError = message;
      attempted.lastError = message;

      if (status === 401) {
        await deps.update(attempted);
        stopReason = 'auth';
        break;
      }

      if (status !== undefined && status >= 400 && status < 500) {
        attempted.status = 'failed';
        await deps.update(attempted);
        failed += 1;
        continue;
      }

      // 网络中断 / 超时 / 5xx：保留 pending，等待下一轮
      await deps.update(attempted);
      stopReason = 'network';
      break;
    }
  }

  const after = await deps.list();
  return {
    synced,
    failed,
    remaining: after.length,
    stopReason,
    lastError,
    syncedOrders,
  };
}

function isOrderResponse(value: unknown): value is OrderDto {
  return (
    typeof value === 'object' &&
    value !== null &&
    'orderNo' in value &&
    'items' in value &&
    'user' in value
  );
}

let inFlight: Promise<SyncResult> | null = null;

/** 全局串行补传：任意入口（启动 / online / 轮询 / 手动）共用同一轮 */
export function syncPendingOrders(
  options: SyncOptions = {},
): Promise<SyncResult> {
  if (inFlight) {
    return inFlight;
  }
  inFlight = runSync(defaultSyncDependencies, options).finally(() => {
    inFlight = null;
  });
  return inFlight;
}
