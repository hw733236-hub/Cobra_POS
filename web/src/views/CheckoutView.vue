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
      showCashPopup.value = false;
      showQrPopup.value = false;
      cart.clear();
      showSuccessToast(`Order ${order.orderNo} paid`);
      if (printer.autoPrintReady) {
        const change = payChannel === 'cash' ? changeFen.value : undefined;
        void printer.printOrder(order, change).catch((error) => {
          showFailToast(`Print failed: ${errorMessage(error)}`);
        });
      }
      await router.replace(`/orders/${order.id}`);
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
    <van-nav-bar title="Checkout" left-arrow @click-left="goBack" />

    <template v-if="cart.count > 0">
      <van-cell-group inset class="checkout__items">
        <van-swipe-cell v-for="item in cart.items" :key="item.productId">
          <van-cell :title="item.name" :label="formatMoney(item.priceFen)">
            <template #value>
              <div class="checkout__line">
                <span class="checkout__subtotal">
                  {{ formatMoney(item.priceFen * item.qty) }}
                </span>
                <van-stepper
                  v-model="item.qty"
                  :min="1"
                  integer
                  theme="round"
                />
              </div>
            </template>
          </van-cell>
          <template #right>
            <van-button
              square
              type="danger"
              text="Delete"
              class="checkout__delete"
              @click="cart.remove(item.productId)"
            />
          </template>
        </van-swipe-cell>
      </van-cell-group>

      <div class="checkout__section-title">Payment method</div>
      <div class="channels">
        <div
          v-for="account in enabledAccounts"
          :key="account.channel"
          class="channel"
          :class="{ 'channel--active': account.channel === selectedChannel }"
          @click="selectedChannel = account.channel"
        >
          {{ channelLabel(account.channel) }}
        </div>
      </div>

      <div class="checkout__total">
        <span>Total</span>
        <span class="checkout__amount">{{ formatMoney(payableFen) }}</span>
      </div>
    </template>

    <van-empty v-else description="Cart is empty">
      <van-button round type="primary" @click="goBack">
        Back to Register
      </van-button>
    </van-empty>

    <div v-if="cart.count > 0" class="checkout__actions">
      <van-button round block plain @click="onCancel">Cancel</van-button>
      <van-button
        round
        block
        type="primary"
        :disabled="!selectedChannel"
        @click="onConfirm"
      >
        Confirm Payment
      </van-button>
    </div>

    <van-popup v-model:show="showCashPopup" position="bottom" round>
      <div class="popup">
        <div class="popup__title">Cash payment</div>
        <div class="popup__row">
          <span>Amount due</span>
          <strong>{{ formatMoney(payableFen) }}</strong>
        </div>
        <van-field
          v-model="receivedInput"
          type="digit"
          label="Received"
          placeholder="0"
        />
        <div class="popup__quick">
          <van-button size="small" plain @click="addReceived(payableFen)">
            Exact
          </van-button>
          <van-button size="small" plain @click="addReceived(1000)">
            +1,000
          </van-button>
          <van-button size="small" plain @click="addReceived(5000)">
            +5,000
          </van-button>
        </div>
        <div class="popup__row">
          <span>Change</span>
          <strong>{{ formatMoney(Math.max(changeFen, 0)) }}</strong>
        </div>
        <van-button
          round
          block
          type="primary"
          :disabled="receivedFen < payableFen"
          :loading="submitting"
          @click="submitOrder"
        >
          Confirm
        </van-button>
      </div>
    </van-popup>

    <van-popup v-model:show="showQrPopup" position="bottom" round>
      <div class="popup">
        <div class="popup__title">{{ channelLabel(selectedChannel) }} payment</div>
        <div class="popup__qr">
          <img
            v-if="selectedAccount?.qrCodeUrl"
            :src="selectedAccount.qrCodeUrl"
            alt="Payment QR code"
          />
          <div v-else class="popup__no-qr">No QR code configured</div>
        </div>
        <div class="popup__row">
          <span>Amount due</span>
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
        <van-button
          round
          block
          type="primary"
          :disabled="offline.online && !proofUrl"
          :loading="submitting"
          @click="submitOrder"
        >
          Confirm Payment
        </van-button>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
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
