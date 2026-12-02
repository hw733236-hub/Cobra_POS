import { defineStore } from 'pinia';

import {
  countPendingOrders,
  enqueueOrder,
  getPendingOrder,
  listPendingOrders,
  removePendingOrder,
  updatePendingOrder,
} from '@/offline/db';
import type { PendingOrderRecord } from '@/offline/db';
import { errorMessage } from '@/offline/errors';
import { syncPendingOrders } from '@/offline/sync';
import type { SyncResult } from '@/offline/sync';
import { useAuthStore } from './auth';
import { usePrinterStore } from './printer';

interface OfflineState {
  online: boolean;
  initialized: boolean;
  syncing: boolean;
  pendingCount: number;
  failedCount: number;
  lastSyncAt: string | null;
  lastError: string | null;
}

let listenersBound = false;
let pollTimer: number | null = null;

export const useOfflineStore = defineStore('offline', {
  state: (): OfflineState => ({
    online: typeof navigator === 'undefined' ? true : navigator.onLine,
    initialized: false,
    syncing: false,
    pendingCount: 0,
    failedCount: 0,
    lastSyncAt: null,
    lastError: null,
  }),
  getters: {
    queuedTotal: (state): number => state.pendingCount + state.failedCount,
  },
  actions: {
    /** 应用启动调用一次：绑定网络事件、刷新队列、尝试补传 */
    init(): void {
      if (this.initialized) {
        return;
      }
      this.initialized = true;
      this.online =
        typeof navigator === 'undefined' ? true : navigator.onLine;

      if (typeof window !== 'undefined' && !listenersBound) {
        listenersBound = true;
        window.addEventListener('online', () => {
          this.online = true;
          void this.syncNow();
        });
        window.addEventListener('offline', () => {
          this.online = false;
        });
      }

      if (typeof window !== 'undefined' && pollTimer === null) {
        pollTimer = window.setInterval(() => {
          if (document.visibilityState === 'visible') {
            void this.syncNow();
          }
        }, 30000);
      }

      // 申请持久化存储，降低浏览器回收待传订单的概率
      if (
        typeof navigator !== 'undefined' &&
        navigator.storage &&
        typeof navigator.storage.persist === 'function'
      ) {
        void navigator.storage.persist();
      }

      void this.refreshCounts();
      void this.syncNow();
    },
    async refreshCounts(): Promise<void> {
      try {
        const counts = await countPendingOrders();
        this.pendingCount = counts.pending;
        this.failedCount = counts.failed;
      } catch {
        // IndexedDB 不可用（隐私模式等）时保持计数不变
      }
    },
    async queue(record: PendingOrderRecord): Promise<void> {
      await enqueueOrder(record);
      await this.refreshCounts();
    },
    /** 串行补传当前登录用户的待处理订单 */
    async syncNow(): Promise<SyncResult | null> {
      const auth = useAuthStore();
      this.online =
        typeof navigator === 'undefined' ? true : navigator.onLine;
      if (!this.online || this.syncing) {
        return null;
      }
      const ownerId = auth.profile?.id;
      if (ownerId === undefined) {
        return null;
      }

      this.syncing = true;
      try {
        const result = await syncPendingOrders({ ownerId });
        if (result.synced > 0) {
          this.lastSyncAt = new Date().toISOString();
        }
        this.lastError = result.lastError;
        if (result.syncedOrders.length > 0) {
          const printer = usePrinterStore();
          if (printer.autoPrintReady) {
            for (const order of result.syncedOrders) {
              void printer.printOrder(order).catch((error) => {
                this.lastError = `Print failed: ${errorMessage(error)}`;
              });
            }
          }
        }
        if (result.stopReason === 'offline') {
          this.online = false;
        }
        return result;
      } catch (error) {
        this.lastError = errorMessage(error);
        return null;
      } finally {
        this.syncing = false;
        await this.refreshCounts();
      }
    },
    /** 单条重试：把 failed 复位为 pending 后立即补传 */
    async retry(clientOrderNo: string): Promise<SyncResult | null> {
      const record = await getPendingOrder(clientOrderNo);
      if (!record) {
        await this.refreshCounts();
        return null;
      }
      await updatePendingOrder({ ...record, status: 'pending', lastError: null });
      const result = await this.syncNow();
      await this.refreshCounts();
      return result;
    },
    /** 全部失败项重试 */
    async retryAllFailed(): Promise<SyncResult | null> {
      const auth = useAuthStore();
      const records = await listPendingOrders();
      for (const record of records) {
        if (
          record.status === 'failed' &&
          (auth.profile?.id === undefined || record.ownerId === auth.profile.id)
        ) {
          await updatePendingOrder({
            ...record,
            status: 'pending',
            lastError: null,
          });
        }
      }
      return this.syncNow();
    },
    async discard(clientOrderNo: string): Promise<void> {
      await removePendingOrder(clientOrderNo);
      await this.refreshCounts();
    },
  },
});
