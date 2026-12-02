<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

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
    await showConfirmDialog({
      title: 'Confirm shift close',
      message:
        'Closing the shift ends the current session and returns to sign in. Continue?',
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
    auth.clear();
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
    <van-nav-bar title="Shift Close" left-arrow @click-left="goBack" />

    <template v-if="summary">
      <van-cell-group inset title="Shift summary" class="shift-close__group">
        <van-cell title="Started at" :value="formatDateTime(summary.startedAt)" />
        <van-cell title="Orders" :value="String(summary.orderCount)" />
      </van-cell-group>

      <van-cell-group inset title="Collected by channel">
        <van-cell title="Cash" :value="formatMoney(summary.cashFen)" />
        <van-cell title="Kpay" :value="formatMoney(summary.kpayFen)" />
        <van-cell title="Wave" :value="formatMoney(summary.waveFen)" />
        <van-cell title="Trusty" :value="formatMoney(summary.trustyFen)" />
        <van-cell title="Refund" :value="`- ${formatMoney(summary.refundFen)}`" />
        <van-cell title="Total collected">
          <template #value>
            <span class="shift-close__total">
              {{ formatMoney(summary.totalFen) }}
            </span>
          </template>
        </van-cell>
      </van-cell-group>

      <van-cell-group inset title="Cash count" class="shift-close__group">
        <van-cell title="Expected cash">
          <template #value>
            <span class="shift-close__total">
              {{ formatMoney(summary.expectedCashFen) }}
            </span>
          </template>
        </van-cell>
        <van-field
          v-model="countedInput"
          type="digit"
          label="Cash counted"
          placeholder="0"
        >
          <template #button>
            <van-button
              size="mini"
              plain
              type="primary"
              @click="countedInput = String(summary.expectedCashFen)"
            >
              Exact
            </van-button>
          </template>
        </van-field>
        <van-cell title="Difference">
          <template #value>
            <van-tag v-if="diffFen !== null" :type="diffType" size="medium">
              {{ diffLabel }}
            </van-tag>
            <span v-else class="shift-close__muted">—</span>
          </template>
        </van-cell>
        <van-field
          v-model="diffNote"
          type="textarea"
          rows="2"
          autosize
          label="Note"
          placeholder="Required when there is a difference"
        />
      </van-cell-group>

      <div class="shift-close__actions">
        <van-button
          block
          round
          type="primary"
          :loading="submitting"
          @click="onConfirmClose"
        >
          Confirm shift close
        </van-button>
      </div>
    </template>

    <van-loading v-else-if="loading" class="shift-close__loading" />

    <van-empty v-else description="No active shift" />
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
