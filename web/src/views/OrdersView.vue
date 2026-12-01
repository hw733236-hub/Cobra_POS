<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';

import {
  exportOrders,
  listOrders,
  type OrderDto,
  type OrderQuery,
} from '@/api/orders';
import type { PayChannel } from '@/api/payment-accounts';
import TabBar from '@/components/TabBar.vue';
import { formatMoney } from '@/utils/money';

type RangeTab = 'today' | 'week' | 'all';

const RANGE_TABS: { label: string; value: RangeTab }[] = [
  { label: 'Today', value: 'today' },
  { label: 'This Week', value: 'week' },
  { label: 'All', value: 'all' },
];

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const CHANNEL_OPTIONS: { label: string; value: PayChannel | '' }[] = [
  { label: 'All', value: '' },
  { label: 'Cash', value: 'cash' },
  { label: 'Kpay', value: 'kpay' },
  { label: 'Wave', value: 'wave' },
  { label: 'Trusty', value: 'trusty' },
];

const router = useRouter();

const range = ref<RangeTab>('today');
const activeTab = ref(0);
const payChannel = ref<PayChannel | ''>('');
const minFenInput = ref('');
const maxFenInput = ref('');

const orders = ref<OrderDto[]>([]);
const page = ref(1);
const pageSize = 20;
const loading = ref(false);
const finished = ref(false);
const refreshing = ref(false);
const exporting = ref(false);

// 筛选浮层草稿
const showFilter = ref(false);
const draftChannel = ref<PayChannel | ''>('');
const draftMin = ref('');
const draftMax = ref('');

// 导出（All 标签时选择自定义时间范围）
const showCalendar = ref(false);
const minDate = new Date(2020, 0, 1);
const maxDate = new Date();

const hasFilter = computed(
  () =>
    payChannel.value !== '' ||
    minFenInput.value !== '' ||
    maxFenInput.value !== '',
);

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  const pad = (v: number) => v.toString().padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
    `${pad(d.getHours())}:${pad(d.getMinutes())}`
  );
}

function buildQuery(p: number): OrderQuery {
  const query: OrderQuery = {
    page: p,
    pageSize,
    range: range.value,
  };
  if (payChannel.value) {
    query.payChannel = payChannel.value;
  }
  const min = Number.parseInt(minFenInput.value, 10);
  const max = Number.parseInt(maxFenInput.value, 10);
  if (Number.isFinite(min)) {
    query.minFen = min;
  }
  if (Number.isFinite(max)) {
    query.maxFen = max;
  }
  return query;
}

async function onLoad(): Promise<void> {
  try {
    const res = await listOrders(buildQuery(page.value));
    orders.value =
      page.value === 1 ? res.items : [...orders.value, ...res.items];
    if (orders.value.length >= res.total) {
      finished.value = true;
    } else {
      page.value += 1;
    }
  } catch (error) {
    finished.value = true;
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
    refreshing.value = false;
  }
}

function reset(): void {
  page.value = 1;
  orders.value = [];
  finished.value = false;
}

async function reload(): Promise<void> {
  reset();
  loading.value = true;
  await onLoad();
}

async function onRefresh(): Promise<void> {
  await reload();
}

function onTabChange(index: number | string): void {
  const tab = RANGE_TABS[Number(index)];
  if (!tab || tab.value === range.value) {
    return;
  }
  range.value = tab.value;
  void reload();
}

function goDetail(id: number): void {
  void router.push(`/orders/${id}`);
}

function openFilter(): void {
  draftChannel.value = payChannel.value;
  draftMin.value = minFenInput.value;
  draftMax.value = maxFenInput.value;
  showFilter.value = true;
}

function applyFilter(): void {
  payChannel.value = draftChannel.value;
  minFenInput.value = draftMin.value;
  maxFenInput.value = draftMax.value;
  showFilter.value = false;
  void reload();
}

function clearFilter(): void {
  draftChannel.value = '';
  draftMin.value = '';
  draftMax.value = '';
}

/** 依据当前时间段标签计算导出起止（本周以周一 00:00 为起点） */
function rangeToDates(tab: RangeTab): { from: string; to: string } {
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  if (tab === 'week') {
    const diff = (start.getDay() + 6) % 7;
    start.setDate(start.getDate() - diff);
  }
  const end = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999,
  );
  return { from: start.toISOString(), to: end.toISOString() };
}

function onExport(): void {
  if (range.value === 'all') {
    showCalendar.value = true;
    return;
  }
  const { from, to } = rangeToDates(range.value);
  void runExport(from, to);
}

function onCalendarConfirm(value: Date | Date[]): void {
  showCalendar.value = false;
  const dates = Array.isArray(value) ? value : [value, value];
  const [start, end] = dates;
  const from = new Date(
    start.getFullYear(),
    start.getMonth(),
    start.getDate(),
  ).toISOString();
  const to = new Date(
    end.getFullYear(),
    end.getMonth(),
    end.getDate(),
    23,
    59,
    59,
    999,
  ).toISOString();
  void runExport(from, to);
}

async function runExport(from: string, to: string): Promise<void> {
  exporting.value = true;
  try {
    const { blob, filename } = await exportOrders(from, to);
    triggerDownload(blob, filename);
    showSuccessToast('Export ready');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Export failed');
  } finally {
    exporting.value = false;
  }
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
</script>

<template>
  <div class="page orders page--tabbed page--narrow">
    <van-nav-bar title="Orders">
      <template #right>
        <span class="nav-action" :class="{ 'nav-action--on': hasFilter }" @click="openFilter">
          Filter
        </span>
      </template>
    </van-nav-bar>

    <van-tabs v-model:active="activeTab" @change="onTabChange">
      <van-tab v-for="tab in RANGE_TABS" :key="tab.value" :title="tab.label" />
    </van-tabs>

    <div class="orders__export">
      <van-button
        block
        plain
        type="primary"
        icon="down"
        :loading="exporting"
        @click="onExport"
      >
        Download orders
      </van-button>
    </div>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <van-list
        v-model:loading="loading"
        :finished="finished"
        finished-text="No more orders"
        @load="onLoad"
      >
        <van-cell
          v-for="order in orders"
          :key="order.id"
          is-link
          @click="goDetail(order.id)"
        >
          <template #title>
            <span class="order__no">{{ order.orderNo }}</span>
            <van-tag
              v-if="order.status === 'refunded'"
              type="danger"
              class="order__tag"
            >
              Refunded
            </van-tag>
          </template>
          <template #label>
            {{ formatDateTime(order.createdAt) }} ·
            {{ CHANNEL_LABELS[order.payChannel] }}
          </template>
          <template #value>
            <span class="order__amount">{{ formatMoney(order.payableFen) }}</span>
          </template>
        </van-cell>
      </van-list>
    </van-pull-refresh>

    <van-empty
      v-if="!loading && !refreshing && orders.length === 0"
      description="No orders"
    />

    <van-popup v-model:show="showFilter" position="bottom" round>
      <div class="filter">
        <div class="filter__title">Filter</div>

        <div class="filter__label">Payment method</div>
        <div class="filter__chips">
          <van-tag
            v-for="option in CHANNEL_OPTIONS"
            :key="option.value || 'all'"
            round
            size="large"
            class="chip"
            :type="draftChannel === option.value ? 'primary' : 'default'"
            @click="draftChannel = option.value"
          >
            {{ option.label }}
          </van-tag>
        </div>

        <div class="filter__label">Amount range (MMK)</div>
        <div class="filter__range">
          <van-field
            v-model="draftMin"
            type="digit"
            placeholder="Min"
            input-align="center"
          />
          <span class="filter__dash">–</span>
          <van-field
            v-model="draftMax"
            type="digit"
            placeholder="Max"
            input-align="center"
          />
        </div>

        <div class="filter__actions">
          <van-button block plain @click="clearFilter">Reset</van-button>
          <van-button block type="primary" @click="applyFilter">Apply</van-button>
        </div>
      </div>
    </van-popup>

    <van-calendar
      v-model:show="showCalendar"
      type="range"
      :min-date="minDate"
      :max-date="maxDate"
      @confirm="onCalendarConfirm"
    />

    <TabBar />
  </div>
</template>

<style scoped>
.orders {
  padding-bottom: calc(64px + var(--cobra-safe-bottom));
}

.nav-action {
  color: var(--cobra-text-muted);
  font-size: 14px;
}

.nav-action--on {
  color: var(--cobra-primary);
}

.orders__export {
  padding: 12px 16px;
}

.order__no {
  font-weight: 600;
  color: var(--cobra-text);
}

.order__tag {
  margin-left: 8px;
}

.order__amount {
  font-weight: 600;
  color: var(--cobra-primary);
}

.filter {
  padding: 20px 16px 24px;
}

.filter__title {
  margin-bottom: 16px;
  font-size: 16px;
  font-weight: 600;
  text-align: center;
}

.filter__label {
  margin: 12px 0 8px;
  font-size: 13px;
  color: var(--cobra-text-muted);
}

.filter__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.chip {
  cursor: pointer;
}

.filter__range {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter__range :deep(.van-field) {
  padding: 6px 10px;
  border: 1px solid var(--cobra-border);
  border-radius: 8px;
}

.filter__dash {
  color: var(--cobra-text-muted);
}

.filter__actions {
  display: flex;
  gap: 12px;
  margin-top: 24px;
}
</style>
