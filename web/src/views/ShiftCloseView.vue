<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  endShift,
  getCurrentShift,
  type ShiftSummaryDto,
} from '@/api/shifts';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import { useOfflineStore } from '@/stores/offline';
import { formatMoney } from '@/utils/money';

const router = useRouter();
const auth = useAuthStore();
const cart = useCartStore();
const offline = useOfflineStore();

const summary = ref<ShiftSummaryDto | null>(null);
const loading = ref(true);
const submitting = ref(false);

const countedInput = ref('');
const diffNote = ref('');

const countedFen = computed(() => {
  const value = Number.parseInt(countedInput.value, 10);
  return Number.isFinite(value) && value >= 0 ? value : null;
});

const diffFen = computed(() => {
  if (!summary.value || countedFen.value === null) {
    return null;
  }
  return countedFen.value - summary.value.expectedCashFen;
});

const diffLabel = computed(() => {
  if (diffFen.value === null) {
    return '';
  }
  if (diffFen.value === 0) {
    return 'Matched';
  }
  return diffFen.value > 0
    ? `Over ${formatMoney(diffFen.value)}`
    : `Short ${formatMoney(Math.abs(diffFen.value))}`;
});

const diffType = computed(() => {
  if (diffFen.value === null || diffFen.value === 0) {
    return 'default';
  }
  return diffFen.value > 0 ? 'warning' : 'danger';
});

onMounted(() => {
  void init();
});

async function init(): Promise<void> {
  // 先补传离线订单，确保班次汇总包含刚恢复网络的订单
  await offline.syncNow();
  await load();
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    summary.value = await getCurrentShift();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function goBack(): void {
  router.back();
}

/** 跳订单页核对缺凭证的订单 */
function reviewOrders(): void {
  void router.push('/orders');
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (v: number) => v.toString().padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

async function onConfirmClose(): Promise<void> {
  if (!summary.value) {
    return;
  }
  if (countedFen.value === null) {
    showFailToast('Please enter cash counted');
    return;
  }
  if (diffFen.value !== 0 && !diffNote.value.trim()) {
    showFailToast('Please add a difference note');
    return;
  }

  if (offline.queuedTotal > 0) {
    try {
      await showConfirmDialog({
        title: 'Unsaved offline orders',
        message: `${offline.queuedTotal} offline order(s) are still waiting to upload and will not be counted in this shift. Close anyway?`,
      });
    } catch {
      return;
    }
  }

  try {
    const proofNote =
      summary.value.missingProofCount > 0
        ? ` ${summary.value.missingProofCount} order(s) still have no payment proof.`
        : '';
    await showConfirmDialog({
      title: 'Confirm shift close',
      message:
        `Closing the shift ends the current session and returns to sign in.${proofNote} Continue?`,
    });
  } catch {
    return;
  }

  submitting.value = true;
  try {
    await endShift(summary.value.shiftId, {
      cashCountedFen: countedFen.value,
      diffNote: diffNote.value.trim() || undefined,
    });
    showSuccessToast('Shift closed');
    cart.clear();
    await auth.signOut();
    await router.replace('/login');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Shift close failed');
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <div class="page shift-close page--narrow">
    <header class="shift-close__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="shift-close__appbar-title">
        <h1>Shift close</h1>
        <span v-if="summary">Started {{ formatDateTime(summary.startedAt) }}</span>
        <span v-else>Reconcile and sign out</span>
      </div>
    </header>

    <main v-if="summary" class="shift-close__main">
      <section class="shift-close__hero">
        <span class="shift-close__hero-label">Expected cash</span>
        <span class="shift-close__hero-value">
          {{ formatMoney(summary.expectedCashFen) }}
        </span>
        <span class="shift-close__hero-support">
          {{ summary.orderCount }} order(s) this shift
        </span>
      </section>

      <section class="shift-close__section">
        <div class="shift-close__section-head">
          <h2>Collected by channel</h2>
        </div>
        <div class="shift-close__card">
          <div class="shift-close__row">
            <span class="shift-close__row-label">
              <span class="md-icon">payments</span>
              Cash
            </span>
            <span>{{ formatMoney(summary.cashFen) }}</span>
          </div>
          <div class="shift-close__row">
            <span class="shift-close__row-label">
              <span class="md-icon">qr_code_2</span>
              Kpay
            </span>
            <span>{{ formatMoney(summary.kpayFen) }}</span>
          </div>
          <div class="shift-close__row">
            <span class="shift-close__row-label">
              <span class="md-icon">waves</span>
              Wave
            </span>
            <span>{{ formatMoney(summary.waveFen) }}</span>
          </div>
          <div class="shift-close__row">
            <span class="shift-close__row-label">
              <span class="md-icon">verified_user</span>
              Trusty
            </span>
            <span>{{ formatMoney(summary.trustyFen) }}</span>
          </div>
          <div class="shift-close__row">
            <span class="shift-close__row-label">
              <span class="md-icon">undo</span>
              Refund
            </span>
            <span class="shift-close__row-refund">
              - {{ formatMoney(summary.refundFen) }}
            </span>
          </div>
          <div class="shift-close__row shift-close__row--total">
            <span>Collected</span>
            <span>{{ formatMoney(summary.grossFen ?? 0) }}</span>
          </div>
          <div class="shift-close__row shift-close__row--total">
            <span>Total (collected − refund)</span>
            <span>{{ formatMoney(summary.totalFen) }}</span>
          </div>
        </div>
      </section>

      <section
        v-if="summary.missingProofCount > 0"
        class="shift-close__section"
      >
        <div class="shift-close__proof" role="alert">
          <span class="md-icon">receipt_long</span>
          <div class="shift-close__proof-body">
            <span class="shift-close__proof-title">
              {{ summary.missingProofCount }} order(s) without payment proof
            </span>
            <span class="shift-close__proof-support">
              {{ formatMoney(summary.missingProofFen) }} on Kpay / Wave /
              Trusty. Confirm the transfers on those apps before closing the
              shift.
            </span>
          </div>
          <button
            type="button"
            class="m3-btn m3-btn--text m3-btn--small"
            @click="reviewOrders"
          >
            Review
          </button>
        </div>
      </section>

      <section class="shift-close__section">
        <div class="shift-close__section-head">
          <h2>Cash count</h2>
        </div>
        <div class="shift-close__card">
          <div class="shift-close__count-head">
            <span class="shift-close__row-label">
              <span class="md-icon">calculate</span>
              Cash counted
            </span>
            <button
              type="button"
              class="m3-chip"
              @click="countedInput = String(summary.expectedCashFen)"
            >
              Exact
            </button>
          </div>
          <label class="m3-field shift-close__field">
            <span class="m3-field__icon material-symbols-rounded"
              >payments</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Cash in drawer (MMK)</span>
              <input
                v-model="countedInput"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>

          <div
            class="shift-close__diff"
            :class="`shift-close__diff--${diffType}`"
          >
            <span class="shift-close__diff-label">Difference</span>
            <span class="shift-close__diff-value">
              {{ diffFen === null ? '—' : diffLabel }}
            </span>
          </div>

          <label
            class="m3-field shift-close__field shift-close__field--note"
          >
            <span class="m3-field__icon material-symbols-rounded">notes</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Note</span>
              <input
                v-model="diffNote"
                class="m3-field__input"
                type="text"
                placeholder="Required when there is a difference"
              />
            </span>
          </label>
        </div>
      </section>

      <div v-if="offline.queuedTotal > 0" class="shift-close__warning">
        <span class="md-icon">cloud_off</span>
        <span>
          {{ offline.queuedTotal }} offline order(s) are still waiting to
          upload and will not be counted in this shift.
        </span>
      </div>

      <div class="shift-close__actions">
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="submitting"
          @click="onConfirmClose"
        >
          {{ submitting ? 'Closing…' : 'Confirm shift close' }}
        </button>
        <p class="md-support shift-close__hint">
          This ends the session and returns to sign in.
        </p>
      </div>
    </main>

    <div v-else-if="loading" class="shift-close__loading">
      <span class="md-icon shift-close__loading-icon">lock_clock</span>
      <p class="md-support">Loading shift…</p>
    </div>

    <div v-else class="shift-close__empty">
      <span class="md-icon shift-close__empty-icon">schedule</span>
      <h2>No active shift</h2>
      <p class="md-support">Start a shift from the register before closing.</p>
    </div>
  </div>
</template>

<style scoped>
.shift-close {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
}

.shift-close__group {
  margin-top: 12px;
}

.shift-close__total {
  font-weight: 600;
  color: var(--cobra-primary);
}

.shift-close__muted {
  color: var(--cobra-text-muted);
}

.shift-close__actions {
  padding: 24px 16px 0;
}

.shift-close__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}
</style>

<style scoped>
.shift-close {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.shift-close__appbar {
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

.shift-close__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.shift-close__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.shift-close__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.shift-close__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.shift-close__hero {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  padding: 24px 20px;
  border-radius: var(--md-shape-xl);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  text-align: center;
}

.shift-close__hero-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.6px;
  opacity: 0.75;
}

.shift-close__hero-value {
  font-size: 2.125rem;
  line-height: 2.5rem;
  font-weight: 600;
  letter-spacing: -0.5px;
}

.shift-close__hero-support {
  font-size: 0.75rem;
  opacity: 0.8;
}

.shift-close__section {
  margin-top: 20px;
}

.shift-close__section-head {
  margin: 0 4px 8px;
}

.shift-close__section-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
}

.shift-close__card {
  padding: 6px 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.shift-close__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 11px 0;
  color: var(--md-on-surface-variant);
  font-size: 0.875rem;
}

.shift-close__row + .shift-close__row {
  border-top: 1px solid var(--md-outline-variant);
}

.shift-close__row > span:last-child {
  color: var(--md-on-surface);
  font-weight: 500;
}

.shift-close__row-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
}

.shift-close__row-label .md-icon {
  font-size: 18px;
  color: var(--md-on-surface-variant);
}

.shift-close__row-refund {
  color: var(--md-error) !important;
}

.shift-close__row--total {
  color: var(--md-on-surface);
  font-weight: 600;
}

.shift-close__row--total > span:last-child {
  color: var(--md-primary);
  font-size: 1.0625rem;
}

.shift-close__count-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 0 4px;
}

.shift-close__count-head .m3-chip {
  height: 36px;
  cursor: pointer;
}

.shift-close__proof {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 14px 14px 14px 16px;
  border-radius: 20px;
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.shift-close__proof > .md-icon {
  flex: 0 0 auto;
  font-size: 22px;
}

.shift-close__proof-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.shift-close__proof-title {
  font-size: 0.875rem;
  font-weight: 600;
}

.shift-close__proof-support {
  font-size: 0.75rem;
  line-height: 1.125rem;
  opacity: 0.9;
}

.shift-close__proof .m3-btn {
  flex: 0 0 auto;
  align-self: center;
  color: inherit;
}

.shift-close__field {
  margin: 8px 0 4px;
  padding: 0;
  border: 0;
  background: transparent;
  min-height: 56px;
}

.shift-close__field--note {
  margin-top: 10px;
}

.shift-close__diff {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 4px 0 10px;
  padding: 12px 14px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-high);
}

.shift-close__diff-label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.shift-close__diff-value {
  font-size: 0.9375rem;
  font-weight: 600;
}

.shift-close__diff--warning {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.shift-close__diff--danger {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.shift-close__diff--default {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.shift-close__diff-label {
  color: currentColor;
  opacity: 0.8;
}

.shift-close__warning {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  margin-top: 16px;
  padding: 12px 14px;
  border-radius: var(--md-shape-lg);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.75rem;
  line-height: 1.125rem;
}

.shift-close__warning .md-icon {
  font-size: 18px;
}

.shift-close__actions {
  margin-top: 24px;
}

.shift-close__hint {
  margin: 8px 0 0;
  text-align: center;
}

.shift-close__loading,
.shift-close__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px 24px;
  text-align: center;
}

.shift-close__loading-icon,
.shift-close__empty-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 42px;
  margin-bottom: 8px;
}

.shift-close__loading .md-support,
.shift-close__empty .md-support {
  margin: 0;
}

.shift-close__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

@media (min-width: 1024px) {
  .shift-close__appbar {
    padding: 8px 24px;
  }

  .shift-close__main {
    padding-top: 16px;
  }
}
</style>
