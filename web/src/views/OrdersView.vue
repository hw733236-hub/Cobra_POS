<script setup lang="ts">
import { computed, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  exportOrders,
  listOrders,
  type OrderDto,
  type OrderQuery,
} from '@/api/orders';
import type { PayChannel } from '@/api/payment-accounts';
import { formatMoney } from '@/utils/money';

type RangeTab = 'today' | 'week' | 'all';

const RANGE_TABS: { label: string; value: RangeTab }[] = [
  { label: 'Today', value: 'today' },
  { label: 'This week', value: 'week' },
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

const exportLabel = computed(() => {
  if (range.value === 'today') {
    return "Download today's orders";
  }
  if (range.value === 'week') {
    return "Download this week's orders";
  }
  return 'Download orders';
});

function formatOrderTime(iso: string): string {
  const d = new Date(iso);
  const pad = (v: number) => v.toString().padStart(2, '0');
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  if (range.value === 'today') {
    return time;
  }
  return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}`;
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
    <div class="orders__toolbar">
      <header class="orders__appbar">
        <div class="orders__appbar-title">
          <h1>Orders</h1>
          <span v-if="orders.length">{{ orders.length }} loaded</span>
          <span v-else>Sales history</span>
        </div>
        <button
          type="button"
          class="m3-icon-btn orders__filter-btn"
          :class="{ 'orders__filter-btn--on': hasFilter }"
          aria-label="Filter orders"
          @click="openFilter"
        >
          <span class="md-icon">filter_list</span>
          <span v-if="hasFilter" class="orders__filter-dot" />
        </button>
      </header>

      <nav class="orders__tabs m3-tabs" aria-label="Order period">
        <button
          v-for="(tab, index) in RANGE_TABS"
          :key="tab.value"
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': range === tab.value }"
          @click="onTabChange(index)"
        >
          {{ tab.label }}
        </button>
      </nav>

      <div class="orders__export">
        <button
          type="button"
          class="m3-btn m3-btn--block orders__export-btn"
          :disabled="exporting"
          @click="onExport"
        >
          <span class="md-icon">download</span>
          {{ exporting ? 'Preparing export…' : exportLabel }}
        </button>
      </div>
    </div>

    <van-pull-refresh v-model="refreshing" @refresh="onRefresh">
      <van-list
        v-model:loading="loading"
        :finished="finished"
        finished-text="No more orders"
        @load="onLoad"
      >
        <div v-if="orders.length" class="orders__list">
          <button
            v-for="order in orders"
            :key="order.id"
            type="button"
            class="order"
            @click="goDetail(order.id)"
          >
            <span
              class="order__icon material-symbols-rounded"
              :class="{
                'order__icon--refunded': order.status === 'refunded',
                'order__icon--partial': order.status === 'partially_refunded',
              }"
            >
              {{ order.status === 'completed' ? 'receipt_long' : 'undo' }}
            </span>
            <span class="order__body">
              <span class="order__headline">
                <span class="order__no">Order #{{ order.id }}</span>
                <span
                  v-if="order.status !== 'completed'"
                  class="order__tag"
                  :class="{
                    'order__tag--partial': order.status === 'partially_refunded',
                  }"
                >
                  {{
                    order.status === 'refunded'
                      ? 'Refunded'
                      : 'Partially refunded'
                  }}</span
                >
              </span>
              <span class="order__meta">
                <span>{{ formatOrderTime(order.createdAt) }}</span>
                <span>{{ formatMoney(order.payableFen) }}</span>
                <span>{{ CHANNEL_LABELS[order.payChannel] }}</span>
              </span>
            </span>
            <span class="order__amount">{{
              formatMoney(order.payableFen)
            }}</span>
            <span class="md-icon order__chevron">chevron_right</span>
          </button>
        </div>
      </van-list>
    </van-pull-refresh>

    <div
      v-if="!loading && !refreshing && orders.length === 0"
      class="orders__empty"
    >
      <span class="md-icon orders__empty-icon">receipt_long</span>
      <h2>No orders</h2>
      <p class="md-support">Sales from this period will appear here.</p>
    </div>

    <van-popup v-model:show="showFilter" class="orders-filter-popup" position="bottom" round>
      <div class="filter" v-sheet-drag="() => (showFilter = false)">
        <span class="filter__handle" />
        <div class="filter__title">Filter orders</div>

        <div class="filter__label">Payment method</div>
        <div class="filter__chips">
          <button
            v-for="option in CHANNEL_OPTIONS"
            :key="option.value || 'all'"
            type="button"
            class="m3-chip"
            :class="{ 'm3-chip--selected': draftChannel === option.value }"
            @click="draftChannel = option.value"
          >
            {{ option.label }}
          </button>
        </div>

        <div class="filter__label">Amount range (MMK)</div>
        <div class="filter__range">
          <label class="m3-field filter__field">
            <span class="m3-field__body">
              <span class="m3-field__label">Minimum</span>
              <input
                v-model="draftMin"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="Min"
              />
            </span>
          </label>
          <span class="filter__dash">–</span>
          <label class="m3-field filter__field">
            <span class="m3-field__body">
              <span class="m3-field__label">Maximum</span>
              <input
                v-model="draftMax"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="Max"
              />
            </span>
          </label>
        </div>

        <div class="filter__actions">
          <button type="button" class="m3-btn m3-btn--outlined" @click="clearFilter">
            Reset
          </button>
          <button type="button" class="m3-btn m3-btn--filled" @click="applyFilter">
            Apply
          </button>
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

  </div>
</template>

<style scoped>
.orders {
  padding-bottom: calc(64px + var(--cobra-safe-bottom));
}

/* 移动端工具栏只是包裹层，不影响原来的纵向排列 */
.orders__toolbar {
  display: contents;
}

.nav-action {
  color: var(--cobra-text-muted);
  font-size: 0.875rem;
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
  font-size: 1rem;
  font-weight: 600;
  text-align: center;
}

.filter__label {
  margin: 12px 0 8px;
  font-size: 0.8125rem;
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

<style scoped>
.orders {
  padding-bottom: calc(96px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.orders__appbar {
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

.orders__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.orders__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.orders__appbar-title span {
  font-size: 0.75rem;
  line-height: 1rem;
  color: var(--md-on-surface-variant);
}

.orders__filter-btn {
  position: relative;
}

.orders__filter-btn--on {
  color: var(--md-primary);
  background: var(--md-primary-container);
}

.orders__filter-dot {
  position: absolute;
  top: 9px;
  right: 9px;
  width: 7px;
  height: 7px;
  border-radius: 50%;
  background: var(--md-primary);
}

.orders__tabs {
  height: 48px;
  border-bottom: 1px solid var(--md-outline-variant);
}

.orders__export {
  padding: 16px 12px 12px;
}

.orders__export-btn {
  min-height: 56px;
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 0.9375rem;
  font-weight: 600;
}

.orders__export-btn:hover:not(:disabled) {
  background: color-mix(in srgb, var(--md-primary-container) 88%, var(--md-primary) 12%);
}

.orders__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0 12px;
}

.order {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  min-height: 76px;
  padding: 14px 16px;
  border: 0;
  border-radius: 24px;
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--md-duration-short) var(--md-ease-standard);
}

.order:hover {
  background: var(--md-surface-container);
}

.order:active {
  background: var(--md-surface-container-high);
}

.order__icon {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 22px;
}

.order__icon--refunded {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.order__icon--partial {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.order__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.order__headline {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.order__no {
  min-width: 0;
  flex: 0 1 auto;
  color: var(--md-on-surface);
  font-size: 1rem;
  line-height: 1.375rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.order__tag {
  flex: 0 0 auto;
  /* 状态标签靠右，与卡片右侧箭头留出间距 */
  margin-left: auto;
  padding: 2px 8px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.4px;
}

.order__tag--partial {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.order__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
  line-height: 1.125rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

/* 移动端保持原来的一行「时间 · 金额 · 渠道」 */
.order__meta > span + span::before {
  content: ' · ';
}

.order__amount {
  display: none;
}

.order__chevron {
  flex: 0 0 auto;
  color: var(--md-outline);
  font-size: 1.125rem;
}

.orders__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.orders__empty-icon {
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

.orders__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.orders__empty .md-support {
  margin: 0;
}

.filter {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.filter__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.filter__title {
  margin-bottom: 20px;
  font-size: 1.375rem;
  font-weight: 500;
  text-align: left;
}

.filter__label {
  margin: 16px 0 10px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.filter__chips {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.filter__chips .m3-chip {
  height: 36px;
  cursor: pointer;
}

.filter__range {
  display: flex;
  align-items: stretch;
  gap: 8px;
}

.filter__field {
  flex: 1;
  min-width: 0;
}

.filter__dash {
  display: flex;
  align-items: center;
  color: var(--md-on-surface-variant);
}

.filter__actions {
  display: flex;
  gap: 8px;
  margin-top: 28px;
}

.filter__actions .m3-btn {
  flex: 1;
}

.orders :deep(.van-list__finished-text),
.orders :deep(.van-list__loading) {
  padding: 16px 0 8px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.orders :deep(.van-pull-refresh) {
  min-height: 200px;
}

@media (min-width: 1024px) {
  /* 桌面端按 POS 收银后台排布：一行工具栏 + 紧贴其下的紧凑订单行 */
  .orders {
    padding: 0 0 32px;
  }

  .orders__toolbar {
    display: flex;
    align-items: center;
    gap: 16px;
    height: 64px;
    padding: 0 24px;
    border-bottom: 1px solid var(--md-outline-variant);
  }

  .orders__appbar {
    position: static;
    flex: 0 0 auto;
    height: auto;
    min-height: 0;
    padding: 0;
    gap: 4px;
    background: transparent;
  }

  .orders__appbar-title {
    flex-direction: row;
    align-items: baseline;
    gap: 8px;
  }

  .orders__appbar h1 {
    font-size: 1.25rem;
  }

  .orders__tabs {
    flex: 0 0 auto;
    height: 44px;
    padding: 0;
    border-bottom: 0;
  }

  .orders__export {
    margin-left: auto;
    padding: 0;
  }

  .orders__export-btn {
    width: auto;
    min-height: 40px;
    padding: 0 20px;
    font-size: 0.875rem;
  }

  .orders__list {
    margin: 0 24px;
    gap: 0;
  }

  .order {
    display: grid;
    grid-template-columns: 40px minmax(0, 1fr) 180px 32px;
    column-gap: 16px;
    min-height: 64px;
    padding: 10px 8px;
    border-radius: 0;
    border-bottom: 1px solid var(--md-outline-variant);
    background: transparent;
  }

  .order:hover {
    background: var(--md-surface-container-low);
  }

  .order__icon {
    width: 32px;
    height: 32px;
    font-size: 18px;
  }

  .order__body {
    display: grid;
    grid-template-columns: 220px minmax(0, 1fr);
    align-items: center;
    column-gap: 16px;
  }

  .order__no {
    font-size: 0.875rem;
  }

  .order__tag {
    margin-left: 0;
  }

  .order__meta {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .order__meta > span + span::before {
    content: none;
  }

  /* 金额单独成列，渠道留在行内 */
  .order__meta > span:nth-child(2) {
    display: none;
  }

  .order__amount {
    display: block;
    text-align: right;
    font-size: 0.9375rem;
    font-weight: 600;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .orders__empty {
    padding-top: 48px;
  }

  /* 桌面端筛选浮层改为窄栏紧凑卡片，不再铺满窗口底部 */
  .filter {
    padding: 0 20px 20px;
  }

  .filter__handle {
    margin: 6px auto 10px;
  }

  .filter__title {
    margin-bottom: 12px;
    font-size: 1.125rem;
  }

  .filter__label {
    margin: 14px 0 8px;
    font-size: 0.75rem;
  }

  .filter__chips .m3-chip {
    height: 32px;
    padding: 0 12px;
    font-size: 0.8125rem;
  }

  .filter__actions {
    margin-top: 16px;
  }

  .filter__actions .m3-btn {
    min-height: 40px;
    font-size: 0.875rem;
  }
}
</style>

<style>
@media (min-width: 1024px) {
  .orders-filter-popup {
    right: 0;
    max-width: 420px;
    margin-right: auto;
    margin-left: auto;
  }
}
</style>

