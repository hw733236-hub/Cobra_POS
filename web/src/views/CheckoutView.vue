<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { UploaderFileListItem } from 'vant';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import {
  listPaymentAccounts,
  type PayChannel,
  type PaymentAccountDto,
} from '@/api/payment-accounts';
import { createOrder } from '@/api/orders';
import { uploadImage } from '@/api/uploads';
import { useCartStore } from '@/stores/cart';
import { formatMoney } from '@/utils/money';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const cart = useCartStore();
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
    const firstEnabled = list.find((account) => account.enabled);
    selectedChannel.value = firstEnabled ? firstEnabled.channel : null;
  } catch (error) {
    showFailToast(
      error instanceof Error ? error.message : 'Failed to load payment methods',
    );
  }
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
  if (!selectedChannel.value) {
    return;
  }
  submitting.value = true;
  try {
    const order = await createOrder({
      clientOrderNo: generateClientOrderNo(),
      items: cart.items.map((item) => ({
        productId: item.productId,
        qty: item.qty,
      })),
      payChannel: selectedChannel.value,
      proofUrl: proofUrl.value || undefined,
    });
    showCashPopup.value = false;
    showQrPopup.value = false;
    cart.clear();
    showSuccessToast(`Order ${order.orderNo} paid`);
    await router.replace(`/orders/${order.id}`);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Payment failed');
  } finally {
    submitting.value = false;
  }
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
        <div class="popup__label">Payment proof</div>
        <van-uploader
          v-model="proofList"
          :max-count="1"
          :after-read="onProofRead"
          @delete="onProofDelete"
        />
        <van-button
          round
          block
          type="primary"
          :disabled="!proofUrl"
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
</style>
