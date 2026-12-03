<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import { getOrder, refundOrder, type OrderDto } from '@/api/orders';
import type { PayChannel } from '@/api/payment-accounts';
import { useAuthStore } from '@/stores/auth';
import { usePrinterStore } from '@/stores/printer';
import { formatMoney } from '@/utils/money';
import {
  defaultRefundMethod,
  type RefundMethod,
  refundMethodHint,
  refundMethodLabel,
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
const loading = ref(true);
const showPreview = ref(false);
const printLoading = ref(false);

const showRefund = ref(false);
const refundReason = ref('');
const refundRestock = ref(true);
const refundMethod = ref<RefundMethod>('cash');
const refundLoading = ref(false);
const canRefund = computed(
  () => auth.role === 'manager' && order.value?.status === 'completed',
);

onMounted(async () => {
  printer.init();
  const id = Number(route.params.id);
  try {
    order.value = await getOrder(id);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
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
  refundReason.value = '';
  refundRestock.value = true;
  refundMethod.value = order.value
    ? defaultRefundMethod(order.value.payChannel)
    : 'cash';
  showRefund.value = true;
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

  try {
    await showConfirmDialog({
      title: 'Refund this order?',
      message:
        `Full refund ${formatMoney(order.value.payableFen)} by ` +
        `${refundMethodLabel(refundMethod.value).toLowerCase()}. ` +
        (refundRestock.value
          ? 'Inventory will be restocked.'
          : 'Inventory will NOT be restocked.'),
      confirmButtonText: 'Refund',
      confirmButtonColor: '#c0392b',
    });
  } catch {
    return;
  }

  refundLoading.value = true;
  try {
    order.value = await refundOrder(order.value.id, {
      reason,
      refundMethod: refundMethod.value,
      restock: refundRestock.value,
    });
    showRefund.value = false;
    showSuccessToast('Order refunded');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Refund failed');
  } finally {
    refundLoading.value = false;
  }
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
            :class="{ 'detail__status--refunded': order.status === 'refunded' }"
          >
            {{ order.status === 'refunded' ? 'Refunded' : 'Completed' }}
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

      <section v-if="order.status === 'refunded'" class="detail__section">
        <div class="detail__section-head">
          <h2>Refund</h2>
          <span class="detail__refund-badge">Refunded</span>
        </div>
        <div class="detail__card">
          <div class="detail__meta-row">
            <span>Refund amount</span>
            <span class="detail__refund-amount">
              {{
                formatMoney(order.refundedFen || order.payableFen)
              }}
            </span>
          </div>
          <div class="detail__meta-row">
            <span>Refund method</span>
            <span>{{
              refundMethodLabel(
                order.refundMethod ?? defaultRefundMethod(order.payChannel),
              )
            }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Refunded at</span>
            <span>{{
              order.refundedAt ? formatDateTime(order.refundedAt) : '-'
            }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Reason</span>
            <span>{{ order.refundReason ?? '-' }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Refunded by</span>
            <span>{{ order.refundedByUser?.name ?? '-' }}</span>
          </div>
          <div class="detail__meta-row">
            <span>Inventory</span>
            <span>{{ order.restocked ? 'Restocked' : 'Not restocked' }}</span>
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
            v-if="canRefund"
            type="button"
            class="m3-btn m3-btn--tonal"
            @click="openRefund"
          >
            <span class="md-icon">undo</span>
            Refund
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
      <div class="refund">
        <span class="refund__handle" />
        <div class="refund__title">Refund order</div>
        <div class="refund__amount">
          {{ order?.orderNo }} · Full refund
          <strong>{{ order ? formatMoney(order.payableFen) : '' }}</strong>
        </div>
        <div class="refund__method">
          <span class="refund__label">Refund to</span>
          <div class="refund__methods" role="radiogroup" aria-label="Refund method">
            <button
              type="button"
              class="refund__method-option"
              :class="{ 'refund__method-option--active': refundMethod === 'cash' }"
              :aria-pressed="refundMethod === 'cash'"
              @click="refundMethod = 'cash'"
            >
              <span class="md-icon">payments</span>
              <span class="refund__method-name">Cash</span>
              <span class="refund__method-hint">{{
                refundMethodHint('cash')
              }}</span>
            </button>
            <button
              type="button"
              class="refund__method-option"
              :class="{ 'refund__method-option--active': refundMethod === 'bank' }"
              :aria-pressed="refundMethod === 'bank'"
              @click="refundMethod = 'bank'"
            >
              <span class="md-icon">account_balance</span>
              <span class="refund__method-name">Bank transfer</span>
              <span class="refund__method-hint">{{
                refundMethodHint('bank')
              }}</span>
            </button>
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
        <label class="refund__restock">
          <span class="refund__restock-body">
            <span class="refund__restock-title">Restock inventory</span>
            <span class="refund__restock-support"
              >Return every item to stock when refunding</span
            >
          </span>
          <van-switch v-model="refundRestock" size="22" />
        </label>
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
            :disabled="refundLoading"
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
  font-size: 13px;
}

.detail__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.detail__nav-action {
  color: var(--cobra-primary);
  font-size: 14px;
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
  font-size: 16px;
  font-weight: 600;
}

.refund__amount {
  padding: 6px 16px 14px;
  color: var(--cobra-text-muted);
  font-size: 13px;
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
  font-size: 22px;
  line-height: 28px;
  font-weight: 500;
}

.detail__appbar-title span {
  font-size: 12px;
  line-height: 16px;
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
  font-size: 11px;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.detail__status--refunded {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.detail__summary-time {
  color: var(--md-on-surface-variant);
  font-size: 12px;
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
  font-size: 12px;
}

.detail__summary-amount {
  margin-top: 2px;
  color: var(--md-on-surface);
  font-size: 30px;
  line-height: 36px;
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
  font-size: 13px;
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
  font-size: 16px;
  font-weight: 500;
}

.detail__refund-badge {
  padding: 2px 8px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 10px;
  font-weight: 600;
  text-transform: uppercase;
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
  font-size: 15px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.detail__item-price {
  color: var(--md-on-surface-variant);
  font-size: 12px;
}

.detail__item-amount {
  flex: 0 0 auto;
  color: var(--md-on-surface);
  font-size: 14px;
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
  font-size: 14px;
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
  font-size: 16px;
  font-weight: 600;
}

.detail__amount-row--total span:last-child {
  color: var(--md-primary);
  font-size: 20px;
} 

.detail__meta-row {
  padding: 10px 12px;
}

.detail__refund-amount {
  color: var(--md-primary);
  font-size: 16px;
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
  font-size: 13px;
}

.detail__proof-none .md-icon {
  font-size: 20px;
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
  font-size: 22px;
  font-weight: 500;
}

.refund__amount {
  margin-bottom: 20px;
  padding: 0;
  color: var(--md-on-surface-variant);
  font-size: 13px;
}

.refund__amount strong {
  margin-left: 6px;
  color: var(--md-on-surface);
  font-size: 16px;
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

.refund__method-option--active .md-icon,
.refund__method-option--active .refund__method-name {
  color: var(--md-on-primary-container);
}

.refund__method-name {
  font-size: 14px;
  font-weight: 600;
}

.refund__method-hint {
  color: var(--md-on-surface-variant);
  font-size: 11px;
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
  font-size: 12px;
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
  font-size: 15px;
}

.refund__count {
  position: absolute;
  right: 12px;
  bottom: 6px;
  color: var(--md-on-surface-variant);
  font-size: 11px;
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
  font-size: 15px;
  font-weight: 500;
}

.refund__restock-support {
  color: var(--md-on-surface-variant);
  font-size: 12px;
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

