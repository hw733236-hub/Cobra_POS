<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
  showToast,
} from 'vant';

import type { PayChannel } from '@/api/payment-accounts';
import { listPendingOrders } from '@/offline/db';
import type { PendingOrderRecord } from '@/offline/db';
import { useAuthStore } from '@/stores/auth';
import { useOfflineStore } from '@/stores/offline';
import { formatMoney } from '@/utils/money';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const router = useRouter();
const auth = useAuthStore();
const offline = useOfflineStore();

const records = ref<PendingOrderRecord[]>([]);
const loading = ref(true);

const lastSyncLabel = computed(() =>
  offline.lastSyncAt
    ? new Date(offline.lastSyncAt).toLocaleString()
    : 'Not synced yet',
);

onMounted(() => {
  void offline.refreshCounts();
  void load();
});

function goBack(): void {
  router.back();
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    records.value = await listPendingOrders();
  } catch {
    showFailToast('Failed to read the offline queue');
  } finally {
    loading.value = false;
  }
}

function statusLabel(record: PendingOrderRecord): string {
  if (!isMine(record)) {
    return 'Other cashier';
  }
  return record.status === 'failed' ? 'Failed' : 'Waiting';
}

function statusType(record: PendingOrderRecord): 'warning' | 'danger' | 'default' {
  if (!isMine(record)) {
    return 'default';
  }
  return record.status === 'failed' ? 'danger' : 'warning';
}

function isMine(record: PendingOrderRecord): boolean {
  return record.ownerId === (auth.profile?.id ?? null);
}

function itemCount(record: PendingOrderRecord): number {
  return record.summary.items.reduce((total, item) => total + item.qty, 0);
}

async function syncNow(): Promise<void> {
  const result = await offline.syncNow();
  await load();
  if (!result) {
    showToast(offline.online ? 'Sync already running' : 'Offline');
    return;
  }
  if (result.synced > 0) {
    showSuccessToast(`${result.synced} order(s) uploaded`);
    return;
  }
  if (result.failed > 0) {
    showFailToast(`${result.failed} order(s) failed`);
    return;
  }
  showToast('Nothing to sync');
}

async function retry(record: PendingOrderRecord): Promise<void> {
  const result = await offline.retry(record.clientOrderNo);
  await load();
  if (result && result.synced > 0) {
    showSuccessToast('Order uploaded');
    return;
  }
  if (result && result.failed > 0) {
    showFailToast(result.lastError || 'Order rejected');
    return;
  }
  showToast(offline.online ? 'Will retry shortly' : 'Offline');
}

async function retryAll(): Promise<void> {
  const result = await offline.retryAllFailed();
  await load();
  if (result && result.synced > 0) {
    showSuccessToast(`${result.synced} order(s) uploaded`);
    return;
  }
  if (result && result.failed > 0) {
    showFailToast(`${result.failed} order(s) still failing`);
    return;
  }
  showToast(offline.online ? 'Nothing to retry' : 'Offline');
}

async function discard(record: PendingOrderRecord): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Discard order',
      message: `Discard the ${formatMoney(record.summary.payableFen)} order? It will not be uploaded.`,
    });
  } catch {
    return;
  }
  await offline.discard(record.clientOrderNo);
  await load();
  showToast('Order discarded');
}
</script>

<template>
  <div class="page queue page--narrow">
    <van-nav-bar title="Offline Orders" left-arrow @click-left="goBack">
      <template #right>
        <span class="nav-action" @click="syncNow">Sync now</span>
      </template>
    </van-nav-bar>

    <van-cell-group inset class="queue__group">
      <van-cell title="Connection">
        <template #value>
          <van-tag :type="offline.online ? 'success' : 'warning'">
            {{ offline.online ? 'Online' : 'Offline' }}
          </van-tag>
        </template>
      </van-cell>
      <van-cell title="Waiting" :value="String(offline.pendingCount)" />
      <van-cell title="Failed" :value="String(offline.failedCount)" />
      <van-cell title="Last upload" :value="lastSyncLabel" />
    </van-cell-group>

    <div v-if="offline.failedCount > 0" class="queue__toolbar">
      <van-button size="small" type="primary" plain @click="retryAll">
        Retry failed
      </van-button>
    </div>

    <div v-if="records.length > 0" class="queue__list">
      <div
        v-for="record in records"
        :key="record.clientOrderNo"
        class="queue__item"
      >
        <div class="queue__top">
          <strong>{{ formatMoney(record.summary.payableFen) }}</strong>
          <span class="queue__tags">
            <van-tag
              v-if="!record.payload.proofUrl && record.summary.payChannel !== 'cash'"
              type="danger"
              plain
            >
              No proof
            </van-tag>
            <van-tag :type="statusType(record)">{{ statusLabel(record) }}</van-tag>
          </span>
        </div>
        <div class="queue__meta">
          {{ CHANNEL_LABELS[record.summary.payChannel] }} ·
          {{ itemCount(record) }} item(s) · {{ record.ownerName }}
        </div>
        <div class="queue__time">
          {{ new Date(record.createdAt).toLocaleString() }} · attempt
          {{ record.attempts }}
        </div>
        <div v-if="record.lastError" class="queue__error">
          {{ record.lastError }}
        </div>
        <div class="queue__actions">
          <van-button
            size="small"
            plain
            type="primary"
            :disabled="!isMine(record)"
            @click="retry(record)"
          >
            Retry
          </van-button>
          <van-button size="small" plain type="danger" @click="discard(record)">
            Discard
          </van-button>
        </div>
      </div>
    </div>

    <van-empty
      v-else-if="!loading"
      description="No orders waiting to upload"
    />
    <van-loading v-else class="queue__loading" />
  </div>
</template>

<style scoped>
.queue {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.queue__group {
  margin-top: 12px;
}

.nav-action {
  color: var(--cobra-primary);
  font-size: 14px;
}

.queue__toolbar {
  display: flex;
  justify-content: flex-end;
  padding: 8px 16px 0;
}

.queue__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 16px 0;
}

.queue__item {
  padding: 12px 14px;
  border: 1px solid var(--cobra-border);
  border-radius: var(--cobra-radius);
  background: var(--cobra-surface);
}

.queue__top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 16px;
}

.queue__tags {
  display: flex;
  align-items: center;
  gap: 6px;
}

.queue__meta {
  margin-top: 4px;
  color: var(--cobra-text-muted);
  font-size: 13px;
}

.queue__time {
  margin-top: 2px;
  color: var(--cobra-text-muted);
  font-size: 12px;
}

.queue__error {
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 12px;
}

.queue__actions {
  display: flex;
  gap: 8px;
  margin-top: 10px;
}

.queue__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}
</style>
