<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showToast } from 'vant';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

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
      confirmButtonText: 'Discard',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  await offline.discard(record.clientOrderNo);
  await load();
  showSuccessToast('Order discarded');
}
</script>

<template>
  <div class="page queue page--narrow">
    <header class="queue__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="queue__appbar-title">
        <h1>Offline orders</h1>
        <span>{{ offline.pendingCount + offline.failedCount }} in queue</span>
      </div>
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Sync now"
        :disabled="!offline.online || offline.syncing"
        @click="syncNow"
      >
        <span class="md-icon">sync</span>
      </button>
    </header>

    <main class="queue__main">
      <section class="queue__status">
        <div class="queue__status-head">
          <span
            class="queue__status-icon md-icon"
            :class="{ 'queue__status-icon--off': !offline.online }"
          >
            {{ offline.online ? 'cloud_done' : 'cloud_off' }}
          </span>
          <div>
            <div class="queue__status-title">
              {{ offline.online ? 'Online' : 'Offline' }}
            </div>
            <div class="queue__status-support">{{ lastSyncLabel }}</div>
          </div>
        </div>
        <div class="queue__counts">
          <div class="queue__count">
            <span class="queue__count-value">{{ offline.pendingCount }}</span>
            <span class="queue__count-label">Waiting</span>
          </div>
          <div class="queue__count">
            <span
              class="queue__count-value"
              :class="{ 'queue__count-value--error': offline.failedCount > 0 }"
            >
              {{ offline.failedCount }}
            </span>
            <span class="queue__count-label">Failed</span>
          </div>
        </div>
      </section>

      <div v-if="offline.failedCount > 0" class="queue__toolbar">
        <button
          type="button"
          class="m3-btn m3-btn--tonal m3-btn--small"
          @click="retryAll"
        >
          <span class="md-icon">refresh</span>
          Retry failed
        </button>
      </div>

      <div v-if="records.length > 0" class="queue__list">
        <article
          v-for="record in records"
          :key="record.clientOrderNo"
          class="queue__item"
        >
          <div class="queue__top">
            <span class="queue__amount">
              {{ formatMoney(record.summary.payableFen) }}
            </span>
            <span class="queue__tags">
              <span
                v-if="record.proofDataUrl"
                class="queue__tag queue__tag--proof"
              >
                Proof saved
              </span>
              <span
                v-else-if="
                  !record.payload.proofUrl &&
                  record.summary.payChannel !== 'cash'
                "
                class="queue__tag queue__tag--danger"
              >
                No proof
              </span>
              <span
                class="queue__tag"
                :class="`queue__tag--${statusType(record)}`"
              >
                {{ statusLabel(record) }}
              </span>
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
            <span class="md-icon">error</span>
            {{ record.lastError }}
          </div>
          <div class="queue__actions">
            <button
              type="button"
              class="m3-btn m3-btn--outlined m3-btn--small"
              :disabled="!isMine(record)"
              @click="retry(record)"
            >
              Retry
            </button>
            <button
              type="button"
              class="m3-btn m3-btn--text-danger m3-btn--small queue__discard"
              @click="discard(record)"
            >
              Discard
            </button>
          </div>
        </article>
      </div>

      <div v-else-if="!loading" class="queue__empty">
        <span class="md-icon queue__empty-icon">cloud_done</span>
        <h2>Nothing to upload</h2>
        <p class="md-support">Orders created offline will appear here.</p>
      </div>

      <div v-else class="queue__loading">
        <p class="md-support">Reading the offline queue…</p>
      </div>
    </main>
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
  font-size: 0.875rem;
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
  font-size: 1rem;
}

.queue__tags {
  display: flex;
  align-items: center;
  gap: 6px;
}

.queue__meta {
  margin-top: 4px;
  color: var(--cobra-text-muted);
  font-size: 0.8125rem;
}

.queue__time {
  margin-top: 2px;
  color: var(--cobra-text-muted);
  font-size: 0.75rem;
}

.queue__error {
  margin-top: 6px;
  padding: 6px 8px;
  border-radius: 6px;
  background: #fef2f2;
  color: #b91c1c;
  font-size: 0.75rem;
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

<style scoped>
.queue {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.queue__appbar {
  position: sticky;
  top: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: 8px;
  height: 64px;
  padding: 8px 12px;
  background: var(--md-surface);
}

.queue__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.queue__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.queue__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.queue__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.queue__status {
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.queue__status-head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.queue__status-icon {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 24px;
}

.queue__status-icon--off {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.queue__status-title {
  font-size: 1.125rem;
  font-weight: 600;
}

.queue__status-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.queue__counts {
  display: flex;
  gap: 8px;
  margin-top: 14px;
}

.queue__count {
  flex: 1;
  display: flex;
  flex-direction: column;
  padding: 10px 12px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
}

.queue__count-value {
  font-size: 1.5rem;
  line-height: 1.875rem;
  font-weight: 600;
}

.queue__count-value--error {
  color: var(--md-error);
}

.queue__count-label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}

.queue__toolbar {
  display: flex;
  justify-content: flex-end;
  padding: 12px 0 0;
}

.queue__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 14px;
}

.queue__item {
  padding: 14px 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.queue__top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.queue__amount {
  font-size: 1.25rem;
  line-height: 1.625rem;
  font-weight: 600;
}

.queue__tags {
  display: flex;
  align-items: center;
  gap: 4px;
}

.queue__tag {
  padding: 2px 8px;
  border-radius: var(--md-shape-full);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
}

.queue__tag--warning {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.queue__tag--danger {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.queue__tag--proof {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.queue__meta {
  margin-top: 4px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.queue__time {
  margin-top: 2px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.queue__error {
  display: flex;
  align-items: flex-start;
  gap: 6px;
  margin-top: 8px;
  padding: 8px 10px;
  border-radius: var(--md-shape-md);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.75rem;
  line-height: 1.0625rem;
}

.queue__error .md-icon {
  flex: 0 0 auto;
  font-size: 16px;
}

.queue__actions {
  display: flex;
  justify-content: flex-end;
  gap: 4px;
  margin-top: 10px;
}

.queue__discard {
  color: var(--md-error);
}

.queue__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.queue__empty-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 42px;
  margin-bottom: 8px;
}

.queue__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.queue__empty .md-support {
  margin: 0;
}

.queue__loading .md-support {
  margin: 0;
}

@media (min-width: 1024px) {
  .queue__appbar {
    padding: 8px 24px;
  }

  .queue__main {
    padding-top: 16px;
  }

  .queue__list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
