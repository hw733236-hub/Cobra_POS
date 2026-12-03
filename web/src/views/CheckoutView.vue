<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { UploaderFileListItem } from 'vant';
import {
  showConfirmDialog,
  showDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import {
  listPaymentAccounts,
  type PayChannel,
  type PaymentAccountDto,
} from '@/api/payment-accounts';
import { createOrder } from '@/api/orders';
import type { CreateOrderPayload } from '@/api/orders';
import { uploadImage } from '@/api/uploads';
import {
  enqueueOrder,
  readPaymentAccountsSnapshot,
  savePaymentAccountsSnapshot,
} from '@/offline/db';
import type { OfflineOrderSummary } from '@/offline/db';
import { errorMessage, isNetworkFailure } from '@/offline/errors';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import { useOfflineStore } from '@/stores/offline';
import { usePrinterStore } from '@/stores/printer';
import { formatMoney } from '@/utils/money';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

/** How long the success alert stays up before the order detail opens. */
const PAID_ALERT_MS = 1800;

interface PaidAlert {
  orderNo: string;
  amountFen: number;
  channel: PayChannel;
}

const cart = useCartStore();
const auth = useAuthStore();
const offline = useOfflineStore();
const printer = usePrinterStore();
const router = useRouter();

const accounts = ref<PaymentAccountDto[]>([]);
const selectedChannel = ref<PayChannel | null>(null);
const submitting = ref(false);

const showCashPopup = ref(false);
const showQrPopup = ref(false);
const paidAlert = ref<PaidAlert | null>(null);
const receivedInput = ref('');
const proofList = ref<UploaderFileListItem[]>([]);
const proofUrl = ref('');

const payableFen = computed(() => cart.subtotalFen);
const enabledAccounts = computed(() =>
  accounts.value.filter((account) => account.enabled),
);
const selectedAccount = computed(
  () =>
    enabledAccounts.value.find(
      (account) => account.channel === selectedChannel.value,
    ) ?? null,
);
const receivedFen = computed(() => {
  const value = Number.parseInt(receivedInput.value, 10);
  return Number.isFinite(value) && value > 0 ? value : 0;
});
const changeFen = computed(() => receivedFen.value - payableFen.value);

onMounted(() => {
  void loadAccounts();
});

async function loadAccounts(): Promise<void> {
  try {
    const list = await listPaymentAccounts();
    accounts.value = list;
    selectDefaultChannel(list);
    void savePaymentAccountsSnapshot(list);
  } catch (error) {
    // 离线时使用上次成功加载的收款渠道快照
    const snapshot = await readPaymentAccountsSnapshot();
    if (snapshot) {
      accounts.value = snapshot.data;
      selectDefaultChannel(snapshot.data);
    } else {
      showFailToast(errorMessage(error));
    }
  }
}

function selectDefaultChannel(list: PaymentAccountDto[]): void {
  const firstEnabled = list.find((account) => account.enabled);
  selectedChannel.value = firstEnabled ? firstEnabled.channel : null;
}

function channelLabel(channel: PayChannel | null): string {
  return channel ? CHANNEL_LABELS[channel] : '';
}

function methodIcon(channel: PayChannel): string {
  const icons: Record<PayChannel, string> = {
    cash: 'payments',
    kpay: 'qr_code',
    wave: 'waves',
    trusty: 'verified_user',
  };
  return icons[channel];
}

function onHold(): void {
  // The cart lives in the Pinia store, so returning to the register keeps the
  // sale intact and the cashier can resume it from the cart bar.
  showSuccessToast('Cart held — finish it from the register');
  goBack();
}

function goBack(): void {
  void router.replace('/register');
}

function onConfirm(): void {
  if (!selectedChannel.value) {
    showFailToast('Please select a payment method');
    return;
  }
  if (selectedChannel.value === 'cash') {
    receivedInput.value = '';
    showCashPopup.value = true;
    return;
  }
  proofList.value = [];
  proofUrl.value = '';
  showQrPopup.value = true;
}

function addReceived(amountFen: number): void {
  receivedInput.value = String(receivedFen.value + amountFen);
}

async function onProofRead(
  item: UploaderFileListItem | UploaderFileListItem[],
): Promise<void> {
  const file = Array.isArray(item) ? item[0] : item;
  if (!file?.file) {
    return;
  }
  file.status = 'uploading';
  file.message = 'Uploading...';
  try {
    const result = await uploadImage(file.file);
    file.status = 'done';
    file.message = '';
    file.url = result.url;
    proofUrl.value = result.url;
  } catch (error) {
    file.status = 'failed';
    file.message = 'Failed';
    showFailToast(error instanceof Error ? error.message : 'Upload failed');
  }
}

function onProofDelete(): boolean {
  proofUrl.value = '';
  return true;
}

async function submitOrder(): Promise<void> {
  if (!selectedChannel.value || submitting.value) {
    return;
  }
  const payChannel = selectedChannel.value;

  // 离线时无法上传收款凭证：仅二维码渠道需要二次确认
  if (!offline.online && payChannel !== 'cash' && !proofUrl.value) {
    try {
      await showConfirmDialog({
        title: 'No payment proof',
        message:
          'You are offline. This order will be saved and uploaded without a payment proof. Continue?',
      });
    } catch {
      return;
    }
  }

  const summary: OfflineOrderSummary = {
    items: cart.items.map((item) => ({
      productId: item.productId,
      name: item.name,
      priceFen: item.priceFen,
      qty: item.qty,
    })),
    payableFen: payableFen.value,
    payChannel,
  };
  const payload: CreateOrderPayload = {
    clientOrderNo: generateClientOrderNo(),
    items: cart.items.map((item) => ({
      productId: item.productId,
      qty: item.qty,
    })),
    payChannel,
    proofUrl: proofUrl.value || undefined,
  };

  submitting.value = true;
  try {
    if (!offline.online) {
      await saveOffline(payload, summary);
      return;
    }
    try {
      const order = await createOrder(payload);
      // 结算金额与找零必须在清空购物车前取快照
      const paidFen = payableFen.value;
      const change = payChannel === 'cash' ? changeFen.value : undefined;
      showCashPopup.value = false;
      showQrPopup.value = false;
      paidAlert.value = {
        orderNo: order.orderNo,
        amountFen: paidFen,
        channel: payChannel,
      };
      if (printer.autoPrintReady) {
        void printer.printOrder(order, change).catch((error) => {
          showFailToast(`Print failed: ${errorMessage(error)}`);
        });
      }
      await new Promise((resolve) => setTimeout(resolve, PAID_ALERT_MS));
      paidAlert.value = null;
      await router.replace(`/orders/${order.id}`);
      cart.clear();
    } catch (error) {
      // 网络中断 / 超时：订单入队，clientOrderNo 幂等保证补传不会重复
      if (isNetworkFailure(error)) {
        await saveOffline(payload, summary);
        return;
      }
      showFailToast(errorMessage(error));
    }
  } finally {
    submitting.value = false;
  }
}

async function saveOffline(
  payload: CreateOrderPayload,
  summary: OfflineOrderSummary,
): Promise<void> {
  try {
    await enqueueOrder({
      clientOrderNo: payload.clientOrderNo,
      payload,
      summary,
      ownerId: auth.profile?.id ?? null,
      ownerName: auth.displayName || 'Unknown cashier',
      createdAt: new Date().toISOString(),
      attempts: 0,
      lastError: null,
      lastAttemptAt: null,
      status: 'pending',
    });
    await offline.refreshCounts();
  } catch {
    showFailToast('Failed to save the order offline');
    return;
  }

  showCashPopup.value = false;
  showQrPopup.value = false;
  await showDialog({
    title: 'Saved offline',
    message: `${formatMoney(summary.payableFen)} order saved. It will upload automatically when the connection returns.`,
    confirmButtonText: 'OK',
  });
  cart.clear();
  await router.replace('/register');
}

async function onCancel(): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Cancel checkout',
      message: 'Clear the cart and return to the register?',
    });
  } catch {
    return;
  }
  cart.clear();
  goBack();
}

function generateClientOrderNo(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto) {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}
</script>

<template>
  <div class="page checkout page--narrow">
    <header class="checkout__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back to POS"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="checkout__appbar-title">
        <h1>Payment</h1>
        <span v-if="cart.count > 0"
          >{{ cart.count }} item(s) · {{ channelLabel(selectedChannel) || 'Choose method' }}</span
        >
      </div>
      <span class="checkout__appbar-spacer" />
    </header>

    <main v-if="cart.count > 0" class="checkout__main">
      <section class="checkout__items">
        <div class="checkout__items-head">
          <h2>Order</h2>
          <span class="checkout__items-count">{{ cart.count }} item(s)</span>
        </div>
        <div class="checkout__list">
          <div
            v-for="item in cart.items"
            :key="item.productId"
            class="checkout__line-item"
          >
            <span class="checkout__line-avatar material-symbols-rounded">
              shopping_bag
            </span>
            <div class="checkout__line-body">
              <span class="checkout__line-name">{{ item.name }}</span>
              <span class="checkout__line-price"
                >{{ formatMoney(item.priceFen) }} each</span
              >
            </div>
            <div class="checkout__line-controls">
              <van-stepper v-model="item.qty" :min="1" integer theme="round" />
              <span class="checkout__subtotal">
                {{ formatMoney(item.priceFen * item.qty) }}
              </span>
              <button
                type="button"
                class="checkout__delete m3-icon-btn"
                aria-label="Remove item"
                @click="cart.remove(item.productId)"
              >
                <span class="md-icon md-icon--sm">close</span>
              </button>
            </div>
          </div>
        </div>
      </section>

      <section class="checkout__section">
        <div class="checkout__section-head">
          <h2>Payment method</h2>
          <span class="md-support">Choose how the customer paid</span>
        </div>
        <div class="channels">
          <button
            v-for="account in enabledAccounts"
            :key="account.channel"
            type="button"
            class="channel"
            :class="{ 'channel--active': account.channel === selectedChannel }"
            @click="selectedChannel = account.channel"
          >
            <span class="md-icon channel__icon">{{
              methodIcon(account.channel)
            }}</span>
            {{ channelLabel(account.channel) }}
          </button>
        </div>
      </section>

      <div class="checkout__total">
        <div>
          <span class="checkout__total-label">Total</span>
          <span class="checkout__total-support">Amount due</span>
        </div>
        <span class="checkout__amount">{{ formatMoney(payableFen) }}</span>
      </div>

      <div class="checkout__actions">
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block checkout__confirm"
          :disabled="!selectedChannel"
          @click="onConfirm"
        >
          <span class="md-icon">check_circle</span>
          Confirm payment
        </button>
        <div class="m3-btn-group checkout__secondary">
          <button type="button" class="m3-btn m3-btn--tonal" @click="onHold">
            Hold
          </button>
          <button type="button" class="m3-btn m3-btn--outlined" @click="onCancel">
            Cancel
          </button>
        </div>
      </div>
    </main>

    <div v-else class="checkout__empty">
      <span class="md-icon checkout__empty-icon">shopping_cart</span>
      <h2>Your cart is empty</h2>
      <p class="md-support">Add products in POS to start a sale.</p>
      <button type="button" class="m3-btn m3-btn--filled" @click="goBack">
        Back to POS
      </button>
    </div>

    <van-popup v-model:show="showCashPopup" position="bottom" round>
      <div class="popup">
        <span class="popup__handle" />
        <div class="popup__title">Cash payment</div>
        <div class="popup__amount-card">
          <span class="popup__amount-label">Amount due</span>
          <strong>{{ formatMoney(payableFen) }}</strong>
        </div>
        <label class="m3-field popup__field">
          <span class="m3-field__icon material-symbols-rounded">payments</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Received</span>
            <input
              v-model="receivedInput"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="0"
            />
          </span>
          <span class="popup__unit">MMK</span>
        </label>
        <div class="popup__quick">
          <button type="button" class="m3-chip" @click="addReceived(payableFen)">
            Exact
          </button>
          <button type="button" class="m3-chip" @click="addReceived(1000)">
            + 1,000
          </button>
          <button type="button" class="m3-chip" @click="addReceived(5000)">
            + 5,000
          </button>
        </div>
        <div class="popup__row popup__change">
          <span>Change</span>
          <strong>{{ formatMoney(Math.max(changeFen, 0)) }}</strong>
        </div>
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="receivedFen < payableFen || submitting"
          @click="submitOrder"
        >
          {{ submitting ? 'Processing…' : 'Confirm payment' }}
        </button>
      </div>
    </van-popup>

    <van-popup v-model:show="showQrPopup" position="bottom" round>
      <div class="popup">
        <span class="popup__handle" />
        <div class="popup__title">{{ channelLabel(selectedChannel) }} payment</div>
        <div class="popup__qr">
          <img
            v-if="selectedAccount?.qrCodeUrl"
            :src="selectedAccount.qrCodeUrl"
            alt="Payment QR code"
          />
          <div v-else class="popup__no-qr">No QR code configured</div>
        </div>
        <div class="popup__amount-card">
          <span class="popup__amount-label">Amount due</span>
          <strong>{{ formatMoney(payableFen) }}</strong>
        </div>
        <div v-if="!offline.online" class="popup__note">
          Offline — proof upload is unavailable. The order will be saved and
          synced without a proof.
        </div>
        <div class="popup__label">Payment proof</div>
        <van-uploader
          v-model="proofList"
          :max-count="1"
          :disabled="!offline.online"
          :after-read="onProofRead"
          @delete="onProofDelete"
        />
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="(offline.online && !proofUrl) || submitting"
          @click="submitOrder"
        >
          {{ submitting ? 'Processing…' : 'Confirm payment' }}
        </button>
      </div>
    </van-popup>

    <Transition name="paid-alert">
      <div
        v-if="paidAlert"
        class="paid-alert"
        role="alert"
        aria-live="assertive"
      >
        <div class="paid-alert__card">
          <span class="paid-alert__badge">
            <span class="md-icon">check</span>
          </span>
          <h2 class="paid-alert__title">Payment successful</h2>
          <p class="paid-alert__amount">{{ formatMoney(paidAlert.amountFen) }}</p>
          <p class="paid-alert__meta">
            {{ channelLabel(paidAlert.channel) }} · {{ paidAlert.orderNo }}
          </p>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.paid-alert {
  position: fixed;
  inset: 0;
  z-index: 3000;
  display: grid;
  place-items: center;
  padding: 24px;
  background: rgb(0 0 0 / 40%);
}

.paid-alert__card {
  width: min(320px, 100%);
  padding: 28px 24px 24px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-high);
  box-shadow: 0 18px 48px rgb(0 0 0 / 26%);
  text-align: center;
  animation: paid-alert-pop 260ms var(--md-ease-spring);
}

.paid-alert__badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 64px;
  height: 64px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-primary);
}

.paid-alert__badge .md-icon {
  font-size: 34px;
}

.paid-alert__title {
  margin: 16px 0 0;
  font-size: 20px;
  font-weight: 600;
  color: var(--md-on-surface);
}

.paid-alert__amount {
  margin: 6px 0 0;
  font-size: 28px;
  font-weight: 700;
  font-variant-numeric: tabular-nums;
  letter-spacing: -0.4px;
  color: var(--md-on-surface);
}

.paid-alert__meta {
  margin: 8px 0 0;
  font-size: 13px;
  color: var(--md-on-surface-variant);
  word-break: break-all;
}

.paid-alert-enter-active,
.paid-alert-leave-active {
  transition: opacity 200ms ease;
}

.paid-alert-enter-from,
.paid-alert-leave-to {
  opacity: 0;
}

@keyframes paid-alert-pop {
  from {
    opacity: 0;
    transform: scale(0.92);
  }
  to {
    opacity: 1;
    transform: scale(1);
  }
}

@media (prefers-reduced-motion: reduce) {
  .paid-alert__card {
    animation: none;
  }
}

.checkout {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.checkout__items {
  margin-top: 12px;
}

.checkout__line {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 12px;
}

.checkout__subtotal {
  font-weight: 600;
  color: var(--cobra-text);
}

.checkout__delete {
  height: 100%;
}

.checkout__section-title {
  margin: 20px 16px 8px;
  font-size: 14px;
  font-weight: 600;
  color: var(--cobra-text);
}

.channels {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0 16px;
}

.channel {
  padding: 8px 18px;
  border: 1px solid var(--cobra-border);
  border-radius: 999px;
  background: var(--cobra-surface);
  color: var(--cobra-text);
  cursor: pointer;
}

.channel--active {
  border-color: var(--cobra-primary);
  background: var(--cobra-primary);
  color: var(--cobra-on-primary);
}

.checkout__total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 24px 16px 0;
  padding: 16px;
  border-radius: var(--cobra-radius);
  background: var(--cobra-surface);
  font-size: 16px;
  font-weight: 600;
}

.checkout__amount {
  font-size: 22px;
  color: var(--cobra-primary);
}

.checkout__actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 24px 16px 0;
}

.popup {
  padding: 20px 16px 24px;
}

.popup__title {
  margin-bottom: 16px;
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.popup__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 0;
  font-size: 15px;
}

.popup__quick {
  display: flex;
  gap: 8px;
  margin: 12px 0;
}

.popup__qr {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 180px;
  margin-bottom: 12px;
  background: #f2f3f5;
  border-radius: 8px;
}

.popup__qr img {
  max-width: 180px;
  max-height: 180px;
}

.popup__no-qr {
  color: var(--cobra-text-muted);
  font-size: 13px;
}

.popup__label {
  margin: 8px 0;
  font-size: 13px;
  color: var(--cobra-text-muted);
}

.popup__note {
  margin: 8px 0 4px;
  padding: 8px 10px;
  border-radius: 8px;
  background: #fff7ed;
  color: #b45309;
  font-size: 12px;
  line-height: 1.5;
}
</style>

<style scoped>
.checkout {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.checkout__appbar {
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

.checkout__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.checkout__appbar-title h1 {
  margin: 0;
  font-size: 22px;
  line-height: 28px;
  font-weight: 500;
}

.checkout__appbar-title span {
  font-size: 12px;
  line-height: 16px;
  color: var(--md-on-surface-variant);
}

.checkout__main {
  width: 100%;
  max-width: 560px;
  margin: 0 auto;
  padding: 8px 16px 0;
}

.checkout__items {
  margin-top: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
  overflow: hidden;
}

.checkout__items-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 20px 20px 12px;
}

.checkout__items-head h2 {
  margin: 0;
  font-size: 18px;
  line-height: 24px;
  font-weight: 600;
}

.checkout__items-count {
  padding: 4px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 12px;
  font-weight: 600;
}

.checkout__list {
  padding: 0 8px 8px;
}

.checkout__line-item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: var(--md-shape-md);
}

.checkout__line-item:hover {
  background: var(--md-surface-container);
}

.checkout__line-avatar {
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

.checkout__line-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.checkout__line-name {
  color: var(--md-on-surface);
  font-size: 15px;
  line-height: 20px;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.checkout__line-price {
  color: var(--md-on-surface-variant);
  font-size: 12px;
  line-height: 16px;
}

.checkout__line-controls {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  gap: 8px;
}

.checkout__subtotal {
  min-width: 72px;
  text-align: right;
  color: var(--md-on-surface);
  font-weight: 600;
}

.checkout__delete {
  width: 32px;
  height: 32px;
  color: var(--md-on-surface-variant);
}

.checkout__section {
  margin-top: 24px;
}

.checkout__section-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin: 0 4px 10px;
}

.checkout__section-head h2 {
  margin: 0;
  font-size: 16px;
  font-weight: 500;
}

.channels {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 0;
}

.channel {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  height: 44px;
  padding: 0 18px;
  border: 1px solid var(--md-outline-variant);
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  transition:
    background-color var(--md-duration-short) var(--md-ease-standard),
    border-color var(--md-duration-short) var(--md-ease-standard);
}

.channel__icon {
  font-size: 18px;
}

.channel--active {
  border-color: var(--md-primary-container);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-weight: 600;
}

.checkout__total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  margin: 24px 0 0;
  padding: 20px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container);
}

.checkout__total-label {
  font-size: 16px;
  font-weight: 500;
}

.checkout__total-support {
  display: block;
  font-size: 12px;
  color: var(--md-on-surface-variant);
}

.checkout__amount {
  font-size: 24px;
  line-height: 30px;
  font-weight: 600;
  color: var(--md-primary);
}

.checkout__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  margin: 20px 0 0;
}

.checkout__confirm {
  min-height: 56px;
}

.checkout__secondary {
  gap: 8px;
}

.checkout__empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  padding: 48px 24px;
  text-align: center;
}

.checkout__empty-icon {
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

.checkout__empty h2 {
  margin: 0;
  font-size: 20px;
  font-weight: 500;
}

.checkout__empty .md-support {
  margin: 0 0 20px;
}

.popup {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.popup__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.popup__title {
  margin: 0 0 16px;
  font-size: 22px;
  line-height: 28px;
  font-weight: 500;
  text-align: left;
}

.popup__amount-card {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 16px;
  padding: 16px 20px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
}

.popup__amount-label {
  color: var(--md-on-surface-variant);
  font-size: 13px;
}

.popup__amount-card strong {
  font-size: 24px;
  color: var(--md-primary);
}

.popup__field {
  margin-bottom: 12px;
}

.popup__unit {
  color: var(--md-on-surface-variant);
  font-size: 12px;
  font-weight: 600;
}

.popup__quick {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin: 0 0 16px;
}

.popup__quick .m3-chip {
  height: 36px;
}

.popup__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin: 12px 2px;
  font-size: 15px;
}

.popup__change strong {
  color: var(--md-primary);
  font-size: 18px;
}

.popup__qr {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 200px;
  margin-bottom: 16px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
}

.popup__qr img {
  max-width: 200px;
  max-height: 200px;
  border-radius: var(--md-shape-sm);
}

.popup__no-qr {
  color: var(--md-on-surface-variant);
  font-size: 13px;
}

.popup__label {
  margin: 8px 0;
  font-size: 13px;
  color: var(--md-on-surface-variant);
}

.popup__note {
  margin: 8px 0 12px;
  padding: 10px 12px;
  border-radius: var(--md-shape-md);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 12px;
  line-height: 18px;
}

.popup__qr + .popup__amount-card {
  margin-top: 0;
}

.popup :deep(.van-uploader__upload) {
  width: 88px;
  height: 88px;
}

@media (max-width: 599px) {
  .checkout__line-item {
    flex-wrap: wrap;
    align-items: flex-start;
  }

  .checkout__line-body {
    flex: 1 1 calc(100% - 52px);
  }

  .checkout__line-name {
    white-space: normal;
    overflow: visible;
    text-overflow: clip;
  }

  .checkout__line-controls {
    flex: 1 0 100%;
    justify-content: flex-end;
    margin-top: 2px;
    padding-left: 52px;
  }

  .checkout__section-head .md-support {
    display: none;
  }

  .checkout__line-price {
    margin-top: 2px;
  }
}

@media (min-width: 1024px) {
  .checkout__appbar {
    padding: 8px 24px;
  }

  .checkout__main {
    padding-top: 16px;
  }

  .checkout__appbar {
    background: var(--md-surface);
  }
}
</style>

