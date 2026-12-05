<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import { getOrder, refundOrder, type OrderDto } from '@/api/orders';
import {
  listPaymentAccounts,
  type PayChannel,
  type PaymentAccountDto,
} from '@/api/payment-accounts';
import { getStore, type StoreDto } from '@/api/store';
import { useAuthStore } from '@/stores/auth';
import { usePrinterStore } from '@/stores/printer';
import { formatMoney } from '@/utils/money';
import {
  defaultRefundMethod,
  maxPartialRefundPercent,
  REFUND_CHANNELS,
  remainingRefundFen,
  type RefundMethod,
  type RefundType,
  refundAmountFromPercent,
  refundActionLabel,
  refundDeadlineFor,
  refundMethodIcon,
  refundMethodLabel,
  refundWindowExpired,
} from '@/utils/refund';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const route = useRoute();
const router = useRouter();
const printer = usePrinterStore();
const auth = useAuthStore();

const order = ref<OrderDto | null>(null);
const store = ref<StoreDto | null>(null);
const paymentAccounts = ref<PaymentAccountDto[]>([]);
const nowMs = ref(Date.now());
let windowTimer: number | undefined;
const loading = ref(true);
const showPreview = ref(false);
const printLoading = ref(false);

const showRefund = ref(false);
const refundReason = ref('');
const refundRestock = ref(true);
const refundMethod = ref<RefundMethod | null>(null);
const refundType = ref<RefundType>('full');
const partialPercent = ref('50');
const refundLoading = ref(false);

const enabledRefundChannels = computed<PayChannel[]>(() =>
  REFUND_CHANNELS.filter((channel) =>
    paymentAccounts.value.some(
      (account) => account.channel === channel && account.enabled,
    ),
  ),
);

const orderRefunds = computed(() => order.value?.refunds ?? []);
const refundedFen = computed(() =>
  order.value
    ? Math.max(
        order.value.refundedFen ?? 0,
        orderRefunds.value.reduce((sum, item) => sum + item.amountFen, 0),
      )
    : 0,
);
const remainingFen = computed(() =>
  order.value ? remainingRefundFen(order.value.payableFen, refundedFen.value) : 0,
);
const maxPartialPercent = computed(() =>
  order.value ? maxPartialRefundPercent(order.value.payableFen, remainingFen.value) : 0,
);
const refundWindowHours = computed(() => store.value?.refundWindowHours ?? 24);
const refundDeadline = computed(() =>
  order.value ? refundDeadlineFor(order.value.createdAt, refundWindowHours.value) : null,
);
const isRefundWindowExpired = computed(() =>
  order.value
    ? refundWindowExpired(
        order.value.createdAt,
        refundWindowHours.value,
        nowMs.value,
      )
    : false,
);
const refundWindowNote = computed(() => {
  if (
    auth.role !== 'manager' ||
    !order.value ||
    order.value.status === 'refunded' ||
    remainingFen.value <= 0 ||
    !refundDeadline.value
  ) {
    return null;
  }
  const deadline = formatDateTime(refundDeadline.value.toISOString());
  const windowText =
    refundWindowHours.value === 1
      ? '1 hour'
      : `${refundWindowHours.value} hours`;
  return isRefundWindowExpired.value
    ? `Refund window expired · ${refundWindowHours.value}-hour limit ended ${deadline}`
    : `Refunds allowed within ${windowText} of sale · until ${deadline}`;
});
const canRefund = computed(
  () =>
    auth.role === 'manager' &&
    !!order.value &&
    order.value.status !== 'refunded' &&
    remainingFen.value > 0 &&
    !isRefundWindowExpired.value,
);
/** 店长始终看到退款入口；不可退时置灰并说明原因，避免按钮凭空消失 */
const isManager = computed(() => auth.role === 'manager');
const refundBlockedLabel = computed(() =>
  order.value
    ? refundActionLabel(
        order.value.status,
        remainingFen.value,
        isRefundWindowExpired.value,
      )
    : 'Refund',
);
const partialAmountFen = computed(() => {
  if (!order.value || refundType.value !== 'partial') {
    return 0;
  }
  const amount = refundAmountFromPercent(
    order.value.payableFen,
    Number(partialPercent.value),
  );
  return Math.min(amount, remainingFen.value);
});
const maxPartialAmountFen = computed(() => {
  if (!order.value || maxPartialPercent.value <= 0) {
    return 0;
  }
  return Math.min(
    refundAmountFromPercent(order.value.payableFen, maxPartialPercent.value),
    remainingFen.value,
  );
});
const refundAmountFen = computed(() =>
  refundType.value === 'full' ? remainingFen.value : partialAmountFen.value,
);
const isFullRefund = computed(
  () => refundAmountFen.value > 0 && refundAmountFen.value === remainingFen.value,
);
const refundMethods = computed(() => {
  const methods = new Set(orderRefunds.value.map((item) => item.method));
  return Array.from(methods)
    .map((method) => refundMethodLabel(method))
    .join(' + ');
});
const refundStatusLabel = computed(() =>
  order.value?.status === 'refunded' ? 'Refunded' : 'Partially refunded',
);

onMounted(async () => {
  printer.init();
  windowTimer = window.setInterval(() => {
    nowMs.value = Date.now();
  }, 30000);
  const id = Number(route.params.id);
  try {
    const [orderResult, storeResult, accountsResult] = await Promise.allSettled([
      getOrder(id),
      getStore(),
      listPaymentAccounts(),
    ]);
    if (orderResult.status === 'fulfilled') {
      order.value = orderResult.value;
    } else {
      throw orderResult.reason;
    }
    if (storeResult.status === 'fulfilled') {
      store.value = storeResult.value;
    }
    if (accountsResult.status === 'fulfilled') {
      paymentAccounts.value = accountsResult.value;
    }
    nowMs.value = Date.now();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
});

onBeforeUnmount(() => {
  if (windowTimer !== undefined) {
    window.clearInterval(windowTimer);
    windowTimer = undefined;
  }
});

function goBack(): void {
  router.back();
}

async function printThermal(): Promise<void> {
  if (!order.value) {
    return;
  }
  printLoading.value = true;
  try {
    await printer.printOrder(order.value);
    showSuccessToast('Receipt sent to printer');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Print failed');
  } finally {
    printLoading.value = false;
  }
}

function printBrowser(): void {
  if (!order.value) {
    return;
  }
  try {
    printer.browserPrintOrder(order.value);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Print failed');
  }
}

function openRefund(): void {
  if (!canRefund.value) {
    return;
  }
  refundReason.value = '';
  refundRestock.value = true;
  refundType.value = 'full';
  refundMethod.value = order.value
    ? defaultRefundMethod(order.value.payChannel, enabledRefundChannels.value)
    : null;
  const suggested = Math.min(50, maxPartialPercent.value);
  partialPercent.value = suggested > 0 ? String(suggested) : '';
  showRefund.value = true;
}

function selectRefundType(type: RefundType): void {
  refundType.value = type;
  if (type === 'partial') {
    const current = Number(partialPercent.value);
    if (!Number.isFinite(current) || current <= 0) {
      partialPercent.value = String(Math.min(50, maxPartialPercent.value));
    }
  }
}

async function submitRefund(): Promise<void> {
  if (!order.value) {
    return;
  }
  const reason = refundReason.value.trim();
  if (!reason) {
    showFailToast('Please enter a refund reason');
    return;
  }
  const method = refundMethod.value;
  if (!method) {
    showFailToast('No refund channel is enabled');
    return;
  }

  let amountFen = remainingFen.value;
  let percentLabel = '';
  if (refundType.value === 'partial') {
    const percent = Number(partialPercent.value);
    if (!Number.isFinite(percent) || percent <= 0) {
      showFailToast('Please enter a refund percentage');
      return;
    }
    if (percent > maxPartialPercent.value + 0.0001) {
      showFailToast(`Percentage cannot exceed ${maxPartialPercent.value}%`);
      return;
    }
    amountFen = refundAmountFromPercent(order.value.payableFen, percent);
    if (amountFen < 1) {
      showFailToast('Refund amount must be at least MMK 1');
      return;
    }
    amountFen = Math.min(amountFen, remainingFen.value);
    percentLabel = `${formatPercent(percent)}% of ${formatMoney(
      order.value.payableFen,
    )}. `;
  }

  const fullRefund = isFullRefund.value;
  try {
    await showConfirmDialog({
      title: fullRefund ? 'Refund remaining amount?' : 'Partial refund?',
      message:
        (fullRefund
          ? `${order.value.status === 'completed' ? 'Full refund' : 'Refund remaining'} ${formatMoney(
              amountFen,
            )} by ${refundMethodLabel(method).toLowerCase()}. `
          : `Partial refund ${formatMoney(amountFen)} (${percentLabel.trim()}) by ${refundMethodLabel(
              method,
            ).toLowerCase()}. `) +
        (fullRefund
          ? refundRestock.value
            ? 'Inventory will be restocked.'
            : 'Inventory will NOT be restocked.'
          : 'Inventory will NOT be restocked for a partial refund.'),
      confirmButtonText: 'Refund',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }

  refundLoading.value = true;
  try {
    order.value = await refundOrder(order.value.id, {
      reason,
      amountFen,
      refundMethod: method,
      restock: fullRefund ? refundRestock.value : false,
    });
    showRefund.value = false;
    showSuccessToast(fullRefund ? 'Order refunded' : 'Partial refund recorded');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Refund failed');
  } finally {
    refundLoading.value = false;
  }
}

function formatPercent(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (v: number) => v.toString().padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
  );
}
</script>

<template>
  <div class="page detail page--narrow">
    <header class="detail__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back to orders"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="detail__appbar-title">
        <h1>Order detail</h1>
        <span v-if="order">{{ order.orderNo }}</span>
        <span v-else>Loading order…</span>
      </div>
      <button
        v-if="order"
        type="button"
        class="m3-icon-btn"
        aria-label="Print receipt"
        @click="printThermal"
      >
        <span class="md-icon">print</span>
      </button>
    </header>

    <main v-if="order" class="detail__main">
      <section class="detail__summary">
        <div class="detail__summary-top">
          <span
            class="detail__status"
            :class="{
              'detail__status--refunded': order.status === 'refunded',
              'detail__status--partial': order.status === 'partially_refunded',
            }"
          >
            {{
              order.status === 'refunded'
                ? 'Refunded'
                : order.status === 'partially_refunded'
                  ? 'Partially refunded'
                  : 'Completed'
            }}
          </span>
          <span class="detail__summary-time">{{
            formatDateTime(order.createdAt)
          }}</span>
        </div>
        <div class="detail__summary-bottom">
          <div>
            <div class="detail__summary-label">Total paid</div>
            <div class="detail__summary-amount">
              {{ formatMoney(order.payableFen) }}
            </div>
          </div>
          <div class="detail__summary-channel">
            <span class="md-icon detail__summary-channel-icon">{{
              order.payChannel === 'cash' ? 'payments' : 'qr_code'
            }}</span>
            {{ CHANNEL_LABELS[order.payChannel] }}
          </div>
        </div>
      </section>

      <section class="detail__section">
        <div class="detail__section-head">
          <h2>Items</h2>
          <span class="md-support">{{ order.items.length }} line(s)</span>
        </div>
        <div class="detail__card detail__items">
          <div v-for="item in order.items" :key="item.id" class="detail__item">
            <span class="detail__item-icon material-symbols-rounded"
              >shopping_bag</span
            >
            <div class="detail__item-body">
              <span class="detail__item-name">{{ item.name }}</span>
              <span class="detail__item-price"
                >{{ formatMoney(item.priceFen) }} × {{ item.qty }}</span
              >
            </div>
            <span class="detail__item-amount">{{
              formatMoney(item.amountFen)
            }}</span>
          </div>
        </div>
      </section>

      <section class="detail__section">
        <div class="detail__section-head">
          <h2>Amount</h2>
        </div>
        <div class="detail__card detail__amounts">
          <div class="detail__amount-row">
            <span>Subtotal</span>
            <span>{{ formatMoney(order.subtotalFen) }}</span>
          </div>
          <div class="detail__amount-row">
            <span>Discount</span>
            <span>- {{ formatMoney(order.discountFen) }}</span>
          </div>
          <div class="detail__divider" />
          <div class="detail__amount-row detail__amount-row--total">
            <span>Total</span>
            <span>{{ formatMoney(order.payableFen) }}</span>
          </div>
        </div>
      </section>

      <section class="detail__section">
        <div class="detail__section-head">
          <h2>Details</h2>
        </div>
        <div class="detail__card">
          <div class="detail__meta-row">
            <span>Order No</span>
            <span>{{ order.orderNo }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Time</span>
            <span>{{ formatDateTime(order.createdAt) }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Payment</span>
            <span>{{ CHANNEL_LABELS[order.payChannel] }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Cashier</span>
            <span>{{ order.user.name }}</span>
          </div>
        </div>
      </section>

      <section v-if="orderRefunds.length" class="detail__section">
        <div class="detail__section-head">
          <h2>Refund</h2>
          <span
            class="detail__refund-badge"
            :class="{
              'detail__refund-badge--partial':
                order.status === 'partially_refunded',
            }"
            >{{ refundStatusLabel }}</span
          >
        </div>
        <div class="detail__card">
          <div class="detail__meta-row">
            <span>Refunded</span>
            <span class="detail__refund-amount">
              {{ formatMoney(refundedFen) }}
              <small>of {{ formatMoney(order.payableFen) }}</small>
            </span>
          </div>
          <div v-if="remainingFen > 0" class="detail__meta-row">
            <span>Remaining</span>
            <span class="detail__refund-remaining">{{
              formatMoney(remainingFen)
            }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Refund method</span>
            <span>{{ refundMethods }}</span>
          </div>

          <div class="detail__refund-history">
            <div
              v-for="refund in orderRefunds"
              :key="refund.id"
              class="detail__refund-record"
            >
              <div class="detail__refund-record-body">
                <span class="detail__refund-record-title">
                  {{ refundMethodLabel(refund.method) }}
                  <small>{{ formatDateTime(refund.createdAt) }}</small>
                </span>
                <span class="detail__refund-record-reason">{{
                  refund.reason
                }}</span>
                <span class="detail__refund-record-by"
                  >{{ refund.refundedByUser.name }} ·
                  {{ refund.restocked ? 'Restocked' : 'No restock' }}</span
                >
              </div>
              <span class="detail__refund-record-amount">{{
                formatMoney(refund.amountFen)
              }}</span>
            </div>
          </div>
        </div>
      </section>

      <section class="detail__section">
        <div class="detail__section-head">
          <h2>Payment proof</h2>
        </div>
        <div class="detail__card detail__proof">
          <button
            v-if="order.proofUrl"
            type="button"
            class="detail__proof-image"
            @click="showPreview = true"
          >
            <img :src="order.proofUrl" alt="Payment proof" />
          </button>
          <span v-else class="detail__proof-none">
            <span class="md-icon">receipt</span>
            {{
              order.payChannel === 'cash'
                ? 'Cash payment · no proof'
                : 'No proof uploaded'
            }}
          </span>
        </div>
      </section>

      <div
        v-if="refundWindowNote"
        class="detail__refund-window"
        :class="{ 'detail__refund-window--expired': isRefundWindowExpired }"
      >
        <span class="md-icon">
          {{ isRefundWindowExpired ? 'lock_clock' : 'schedule' }}
        </span>
        <span>{{ refundWindowNote }}</span>
      </div>

      <div class="detail__actions">
        <div class="m3-btn-group">
          <button
            type="button"
            class="m3-btn m3-btn--filled"
            :disabled="printLoading"
            @click="printThermal"
          >
            <span class="md-icon">print</span>
            {{ printLoading ? 'Printing…' : 'Print receipt' }}
          </button>
          <button
            v-if="isManager"
            type="button"
            class="m3-btn m3-btn--tonal"
            :disabled="!canRefund"
            @click="openRefund"
          >
            <span class="md-icon">{{ canRefund ? 'undo' : 'check_circle' }}</span>
            {{ refundBlockedLabel }}
          </button>
        </div>
        <button
          type="button"
          class="m3-btn m3-btn--text detail__browser-print"
          @click="printBrowser"
        >
          Browser print / PDF
        </button>
      </div>
    </main>

    <van-loading v-else-if="loading" class="detail__loading" />

    <van-empty v-else description="Order not found" />

    <van-popup v-model:show="showRefund" position="bottom" round>
      <div class="refund" v-sheet-drag="() => (showRefund = false)">
        <span class="refund__handle" />
        <div class="refund__title">Refund order</div>
        <div class="refund__amount">
          {{ order?.orderNo }} ·
          {{
            order && remainingFen === order.payableFen
              ? 'Full order'
              : 'Remaining balance'
          }}
          <strong>{{ formatMoney(remainingFen) }}</strong>
        </div>

        <div class="refund__method">
          <span class="refund__label">Refund type</span>
          <div class="refund__methods" role="radiogroup" aria-label="Refund type">
            <button
              type="button"
              class="refund__method-option"
              :class="{ 'refund__method-option--active': refundType === 'full' }"
              :aria-pressed="refundType === 'full'"
              @click="selectRefundType('full')"
            >
              <span class="md-icon">done_all</span>
              <span class="refund__method-name">Full refund</span>
              <span class="refund__method-hint">Refund the remaining amount</span>
            </button>
            <button
              type="button"
              class="refund__method-option"
              :class="{ 'refund__method-option--active': refundType === 'partial' }"
              :aria-pressed="refundType === 'partial'"
              :disabled="maxPartialPercent <= 0"
              @click="selectRefundType('partial')"
            >
              <span class="md-icon">percent</span>
              <span class="refund__method-name">Partial refund</span>
              <span class="refund__method-hint">Choose a percentage</span>
            </button>
          </div>
        </div>

        <label v-if="refundType === 'partial'" class="refund__percent">
          <span class="refund__label">Percent of order total</span>
          <span class="refund__percent-field">
            <input
              v-model="partialPercent"
              class="refund__percent-input"
              type="number"
              min="0.01"
              :max="maxPartialPercent"
              step="0.01"
              inputmode="decimal"
              aria-label="Refund percentage"
            />
            <span class="refund__percent-unit">%</span>
          </span>
          <span class="refund__percent-hint">
            Max {{ maxPartialPercent }}% · up to
            {{ formatMoney(maxPartialAmountFen) }}
          </span>
        </label>

        <div class="refund__preview">
          <div class="refund__preview-main">
            <span>Refund amount</span>
            <strong>{{ formatMoney(refundAmountFen) }}</strong>
          </div>
          <span class="refund__preview-support">
            Remaining after refund:
            {{ formatMoney(Math.max(0, remainingFen - refundAmountFen)) }}
          </span>
        </div>

        <div class="refund__method">
          <span class="refund__label">Refund to</span>
          <div
            v-if="enabledRefundChannels.length"
            class="refund__methods refund__methods--compact"
            role="radiogroup"
            aria-label="Refund method"
          >
            <button
              v-for="channel in enabledRefundChannels"
              :key="channel"
              type="button"
              class="refund__method-option"
              :class="{ 'refund__method-option--active': refundMethod === channel }"
              :aria-pressed="refundMethod === channel"
              :aria-label="refundMethodLabel(channel)"
              @click="refundMethod = channel"
            >
              <span class="md-icon">{{ refundMethodIcon(channel) }}</span>
              <span class="refund__method-name">{{
                refundMethodLabel(channel)
              }}</span>
            </button>
          </div>
          <div v-else class="refund__channels-empty">
            <span class="md-icon">toggle_off</span>
            <span class="refund__channels-empty-copy">
              <strong>No refund channels enabled</strong>
              <span>Turn on Cash, Kpay, Wave or Trusty in Settings → Payment accounts.</span>
            </span>
          </div>
        </div>
        <label class="refund__reason">
          <span class="refund__label">Reason</span>
          <textarea
            v-model="refundReason"
            class="refund__textarea"
            rows="3"
            maxlength="255"
            placeholder="Required, kept on the order"
          />
          <span class="refund__count">{{ refundReason.length }}/255</span>
        </label>
        <label v-if="isFullRefund" class="refund__restock">
          <span class="refund__restock-body">
            <span class="refund__restock-title">Restock inventory</span>
            <span class="refund__restock-support"
              >Return every item to stock after the final refund</span
            >
          </span>
          <van-switch v-model="refundRestock" size="22" />
        </label>
        <div v-else class="refund__partial-note">
          <span class="md-icon">inventory_2</span>
          Partial refunds do not restock inventory until the balance is fully
          refunded.
        </div>
        <div class="refund__actions m3-btn-group">
          <button
            type="button"
            class="m3-btn m3-btn--outlined"
            @click="showRefund = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--danger"
            :disabled="refundLoading || !refundMethod"
            @click="submitRefund"
          >
            {{ refundLoading ? 'Refunding…' : 'Refund' }}
          </button>
        </div>
      </div>
    </van-popup>

    <van-image-preview
      v-model:show="showPreview"
      :images="order?.proofUrl ? [order.proofUrl] : []"
    />
  </div>
</template>

<style scoped>
.detail {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.detail__payable {
  font-weight: 600;
  color: var(--cobra-primary);
}

.proof {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 120px;
  padding: 12px 16px;
}

.proof__none {
  color: var(--cobra-text-muted);
  font-size: 0.8125rem;
}

.detail__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.detail__nav-action {
  color: var(--cobra-primary);
  font-size: 0.875rem;
}

.detail__actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 16px;
}

.refund {
  padding: 20px 0 calc(16px + var(--cobra-safe-bottom));
}

.refund__title {
  padding: 0 16px;
  font-size: 1rem;
  font-weight: 600;
}

.refund__amount {
  padding: 6px 16px 14px;
  color: var(--cobra-text-muted);
  font-size: 0.8125rem;
}

.refund__actions {
  display: flex;
  gap: 10px;
  padding: 16px;
}
</style>

<style scoped>
.detail {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.detail__appbar {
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

.detail__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.detail__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.detail__appbar-title span {
  font-size: 0.75rem;
  line-height: 1rem;
  color: var(--md-on-surface-variant);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail__main {
  width: 100%;
  max-width: 720px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.detail__summary {
  padding: 20px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container);
}

.detail__summary-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.detail__status {
  padding: 4px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.detail__status--refunded {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.detail__status--partial {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.detail__summary-time {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.detail__summary-bottom {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 16px;
  margin-top: 18px;
}

.detail__summary-label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.detail__summary-amount {
  margin-top: 2px;
  color: var(--md-on-surface);
  font-size: 1.875rem;
  line-height: 2.25rem;
  font-weight: 600;
}

.detail__summary-channel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
  font-weight: 500;
}

.detail__summary-channel-icon {
  font-size: 18px;
}

.detail__section {
  margin-top: 24px;
}

.detail__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin: 0 4px 8px;
}

.detail__section-head h2 {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
}

.detail__refund-badge {
  padding: 2px 8px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.detail__refund-badge--partial {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.detail__card {
  padding: 8px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.detail__items {
  padding: 4px;
}

.detail__item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: var(--md-shape-md);
}

.detail__item-icon {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.detail__item-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.detail__item-name {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail__item-price {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.detail__item-amount {
  flex: 0 0 auto;
  color: var(--md-on-surface);
  font-size: 0.875rem;
  font-weight: 600;
}

.detail__amounts {
  padding: 16px 20px;
}

.detail__amount-row,
.detail__meta-row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 8px 0;
  color: var(--md-on-surface-variant);
  font-size: 0.875rem;
}

.detail__amount-row span:last-child,
.detail__meta-row span:last-child {
  color: var(--md-on-surface);
  font-weight: 500;
  text-align: right;
}

.detail__divider {
  height: 1px;
  margin: 8px 0;
  background: var(--md-outline-variant);
}

.detail__amount-row--total {
  font-size: 1rem;
  font-weight: 600;
}

.detail__amount-row--total span:last-child {
  color: var(--md-primary);
  font-size: 1.25rem;
} 

.detail__meta-row {
  padding: 10px 12px;
}

.detail__refund-amount {
  color: var(--md-primary);
  font-size: 1rem;
  font-weight: 600;
}

.detail__refund-amount small {
  margin-left: 4px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 400;
}

.detail__refund-remaining {
  color: var(--md-error);
  font-weight: 600;
}

.detail__refund-history {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-top: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--md-outline-variant);
}

.detail__refund-record {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 12px;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container);
}

.detail__refund-record-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.detail__refund-record-title {
  color: var(--md-on-surface);
  font-size: 0.875rem;
  font-weight: 500;
}

.detail__refund-record-title small {
  margin-left: 6px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  font-weight: 400;
}

.detail__refund-record-reason,
.detail__refund-record-by {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.detail__refund-record-amount {
  flex: 0 0 auto;
  color: var(--md-primary);
  font-size: 0.9375rem;
  font-weight: 600;
}

.detail__proof {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 96px;
  padding: 16px;
}

.detail__proof-image {
  width: 120px;
  height: 120px;
  padding: 0;
  border: 0;
  border-radius: var(--md-shape-md);
  overflow: hidden;
  background: var(--md-surface-container);
  cursor: pointer;
}

.detail__proof-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.detail__proof-none {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.detail__proof-none .md-icon {
  font-size: 20px;
}

.detail__refund-window {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 24px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--md-surface-container);
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.45;
}

.detail__refund-window .md-icon {
  flex: 0 0 auto;
  font-size: 18px;
}

.detail__refund-window--expired {
  background: color-mix(in srgb, var(--md-error) 10%, transparent);
  color: var(--md-error);
}

.detail__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 28px;
  padding: 0;
}

.detail__browser-print {
  min-height: 44px;
}

.detail__loading {
  padding: 64px 0;
}

.refund {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.refund__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.refund__title {
  margin-bottom: 8px;
  padding: 0;
  font-size: 1.375rem;
  font-weight: 500;
}

.refund__amount {
  margin-bottom: 20px;
  padding: 0;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.refund__amount strong {
  margin-left: 6px;
  color: var(--md-on-surface);
  font-size: 1rem;
}

.refund__percent {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin-bottom: 12px;
  padding: 12px 14px;
  border: 1px solid var(--md-outline);
  border-radius: var(--md-shape-md);
}

.refund__percent-field {
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.refund__percent-input {
  width: 96px;
  padding: 2px 0 6px;
  border: 0;
  border-bottom: 1px solid var(--md-outline);
  outline: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 1.5rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.refund__percent-input:focus {
  border-bottom-color: var(--md-primary);
}

.refund__percent-unit {
  color: var(--md-on-surface-variant);
  font-size: 1rem;
  font-weight: 600;
}

.refund__percent-hint {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.refund__preview {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: 12px;
  padding: 12px 14px;
  border-radius: var(--md-shape-md);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.refund__preview-main {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  font-size: 0.8125rem;
  font-weight: 500;
}

.refund__preview-main strong {
  font-size: 1.25rem;
  font-weight: 600;
}

.refund__preview-support {
  font-size: 0.75rem;
  opacity: 0.78;
}

.refund__partial-note {
  display: flex;
  align-items: flex-start;
  gap: 8px;
  margin-top: 12px;
  padding: 10px 12px;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container);
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.4;
}

.refund__partial-note .md-icon {
  flex: 0 0 auto;
  font-size: 18px;
}

.refund__method {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}

.refund__methods {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
}

.refund__methods--compact {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.refund__methods--compact .refund__method-option {
  flex-direction: row;
  gap: 8px;
  align-items: center;
  height: 44px;
  padding: 0 16px;
  border-radius: var(--md-shape-full);
}

.refund__methods--compact .refund__method-option .md-icon {
  margin-bottom: 0;
  font-size: 18px;
}

.refund__methods--compact .refund__method-name {
  font-weight: 500;
  white-space: nowrap;
}

.refund__methods--compact .refund__method-option--active .refund__method-name {
  font-weight: 600;
}

.refund__channels-empty {
  display: flex;
  gap: 10px;
  align-items: flex-start;
  padding: 12px 14px;
  border: 1px dashed var(--md-outline);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-low);
}

.refund__channels-empty .md-icon {
  color: var(--md-on-surface-variant);
  font-size: 20px;
}

.refund__channels-empty-copy {
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.35;
}

.refund__channels-empty-copy strong {
  color: var(--md-on-surface);
  font-size: 0.8125rem;
  font-weight: 600;
}

.refund__method-option {
  display: flex;
  flex-direction: column;
  gap: 2px;
  align-items: flex-start;
  padding: 12px 14px;
  border: 1px solid var(--md-outline);
  border-radius: var(--md-shape-md);
  background: transparent;
  color: var(--md-on-surface);
  text-align: left;
  transition:
    border-color 0.2s ease,
    background-color 0.2s ease;
}

.refund__method-option .md-icon {
  margin-bottom: 2px;
  color: var(--md-on-surface-variant);
  font-size: 20px;
}

.refund__method-option--active {
  border-color: var(--md-primary);
  background: var(--md-primary-container);
}

.refund__method-option:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.refund__method-option--active .md-icon,
.refund__method-option--active .refund__method-name {
  color: var(--md-on-primary-container);
}

.refund__method-name {
  font-size: 0.875rem;
  font-weight: 600;
}

.refund__method-hint {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.3;
}

.refund__method-option--active .refund__method-hint {
  color: color-mix(in srgb, var(--md-on-primary-container) 74%, transparent);
}

.refund__reason {
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 16px 22px;
  border: 1px solid var(--md-outline);
  border-radius: var(--md-shape-md);
}

.refund__label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.refund__textarea {
  width: 100%;
  min-height: 64px;
  padding: 0;
  border: 0;
  outline: 0;
  resize: vertical;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.9375rem;
}

.refund__count {
  position: absolute;
  right: 12px;
  bottom: 6px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.refund__restock {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin-top: 12px;
  padding: 12px 4px;
}

.refund__restock-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.refund__restock-title {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
}

.refund__restock-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.refund__actions {
  margin-top: 20px;
  padding: 0;
}

@media (min-width: 1024px) {
  .detail__appbar {
    padding: 8px 24px;
  }

  .detail__main {
    padding-top: 16px;
  }

  .detail__actions {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
  }

  .detail__actions .m3-btn-group {
    flex: 0 0 auto;
  }
}
</style>

