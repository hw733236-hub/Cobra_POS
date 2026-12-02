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
        `Full refund ${formatMoney(order.value.payableFen)}. ` +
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
    <van-nav-bar title="Order Detail" left-arrow @click-left="goBack">
      <template v-if="order" #right>
        <span class="detail__nav-action" @click="printThermal">Print</span>
      </template>
    </van-nav-bar>

    <template v-if="order">
      <van-cell-group inset title="Summary">
        <van-cell title="Order No" :value="order.orderNo" />
        <van-cell title="Time" :value="formatDateTime(order.createdAt)" />
        <van-cell title="Payment" :value="CHANNEL_LABELS[order.payChannel]" />
        <van-cell title="Cashier" :value="order.user.name" />
        <van-cell title="Status">
          <template #value>
            <van-tag :type="order.status === 'refunded' ? 'danger' : 'success'">
              {{ order.status === 'refunded' ? 'Refunded' : 'Completed' }}
            </van-tag>
          </template>
        </van-cell>
      </van-cell-group>

      <van-cell-group inset title="Items">
        <van-cell
          v-for="item in order.items"
          :key="item.id"
          :title="item.name"
          :label="`${formatMoney(item.priceFen)} × ${item.qty}`"
          :value="formatMoney(item.amountFen)"
        />
      </van-cell-group>

      <van-cell-group inset title="Amount">
        <van-cell title="Subtotal" :value="formatMoney(order.subtotalFen)" />
        <van-cell title="Discount" :value="`- ${formatMoney(order.discountFen)}`" />
        <van-cell title="Payable">
          <template #value>
            <span class="detail__payable">
              {{ formatMoney(order.payableFen) }}
            </span>
          </template>
        </van-cell>
      </van-cell-group>

      <van-cell-group
        v-if="order.status === 'refunded'"
        inset
        title="Refund"
      >
        <van-cell
          title="Refunded at"
          :value="order.refundedAt ? formatDateTime(order.refundedAt) : '-'"
        />
        <van-cell title="Reason" :value="order.refundReason ?? '-'" />
        <van-cell
          title="Refunded by"
          :value="order.refundedByUser?.name ?? '-'"
        />
        <van-cell
          title="Inventory"
          :value="order.restocked ? 'Restocked' : 'Not restocked'"
        />
      </van-cell-group>

      <van-cell-group inset title="Payment proof">
        <div class="proof">
          <van-image
            v-if="order.proofUrl"
            width="120"
            height="120"
            fit="cover"
            radius="8"
            :src="order.proofUrl"
            @click="showPreview = true"
          />
          <span v-else class="proof__none">
            {{
              order.payChannel === 'cash'
                ? 'Cash payment, no proof'
                : 'No proof uploaded'
            }}
          </span>
        </div>
      </van-cell-group>

      <div class="detail__actions">
        <van-button
          block
          type="primary"
          :loading="printLoading"
          @click="printThermal"
        >
          Print receipt
        </van-button>
        <van-button block plain @click="printBrowser">Browser print</van-button>
        <van-button
          v-if="canRefund"
          block
          type="danger"
          plain
          @click="openRefund"
        >
          Refund order
        </van-button>
      </div>
    </template>

    <van-loading v-else-if="loading" class="detail__loading" />

    <van-empty v-else description="Order not found" />

    <van-popup v-model:show="showRefund" position="bottom" round>
      <div class="refund">
        <div class="refund__title">Refund · {{ order?.orderNo }}</div>
        <div class="refund__amount">
          Full refund {{ order ? formatMoney(order.payableFen) : '' }}
        </div>
        <van-cell-group inset>
          <van-field
            v-model="refundReason"
            type="textarea"
            rows="3"
            maxlength="255"
            show-word-limit
            label="Reason"
            placeholder="Required, kept on the order"
          />
          <van-cell title="Restock inventory" center>
            <template #right>
              <van-switch v-model="refundRestock" size="22" />
            </template>
          </van-cell>
        </van-cell-group>
        <div class="refund__actions">
          <van-button block plain @click="showRefund = false">Cancel</van-button>
          <van-button
            block
            type="danger"
            :loading="refundLoading"
            @click="submitRefund"
          >
            Refund
          </van-button>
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
