<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  createExpense,
  getBalanceSheet,
  getCashFlow,
  getIncomeStatement,
  type BalanceSheetDto,
  type CashFlowDto,
  type IncomeStatementDto,
} from '@/api/finance';
import type { PayChannel } from '@/api/payment-accounts';
import { useAuthStore } from '@/stores/auth';
import { downloadCsv } from '@/utils/csv';
import {
  dateOnly,
  formatDateLabel,
  formatMonthLabel,
  formatReportDate,
  parseDateOnly,
} from '@/utils/date';
import { formatMoney } from '@/utils/money';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const CHANNEL_ICONS: Record<string, string> = {
  cash: 'payments',
  kpay: 'qr_code_2',
  wave: 'waves',
  trusty: 'verified_user',
};

function channelIcon(channel: string): string {
  return CHANNEL_ICONS[channel] ?? 'payments';
}

const router = useRouter();
const auth = useAuthStore();

const activeTab = ref('income');
const loading = ref(false);
const fromDate = ref('');
const toDate = ref('');

const showPeriodPicker = ref(false);
const showAsOfPicker = ref(false);
const showExpensePicker = ref(false);
const periodDraft = ref<[Date, Date]>([startOfToday(), startOfToday()]);
const asOfDraft = ref(startOfToday());
const expenseDraft = ref(startOfToday());

const calendarMin = new Date(new Date().getFullYear() - 5, 0, 1);
const calendarMax = startOfToday();

const fromLabel = computed(() =>
  fromDate.value ? formatDateLabel(fromDate.value) : '—',
);
const toLabel = computed(() =>
  toDate.value ? formatDateLabel(toDate.value) : '—',
);
const expenseDateLabel = computed(() =>
  expenseDate.value ? formatDateLabel(expenseDate.value) : 'Select date',
);

/** 北京时间之外的本地日 0 点，避免 Date 比较受时间部分影响。 */
function startOfToday(): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function daysAgo(days: number): Date {
  const date = startOfToday();
  date.setDate(date.getDate() - days);
  return date;
}

function toDateValue(value: string): Date {
  const parsed = parseDateOnly(value);
  return Number.isNaN(parsed.getTime()) ? startOfToday() : parsed;
}

const periodPresets: Array<{
  label: string;
  range: () => [Date, Date];
}> = [
  { label: 'Today', range: () => [startOfToday(), startOfToday()] },
  { label: '7 days', range: () => [daysAgo(6), startOfToday()] },
  {
    label: 'This month',
    range: () => {
      const today = startOfToday();
      return [new Date(today.getFullYear(), today.getMonth(), 1), today];
    },
  },
  {
    label: 'Last month',
    range: () => {
      const today = startOfToday();
      return [
        new Date(today.getFullYear(), today.getMonth() - 1, 1),
        new Date(today.getFullYear(), today.getMonth(), 0),
      ];
    },
  },
];

function applyRange(start: Date, end: Date): void {
  const first = dateOnly(start);
  const last = dateOnly(end);
  fromDate.value = first > last ? last : first;
  toDate.value = first > last ? first : last;
  void loadAll();
}

function applyPreset(preset: { range: () => [Date, Date] }): void {
  const [start, end] = preset.range();
  applyRange(start, end);
}

function openPeriodPicker(): void {
  periodDraft.value = [toDateValue(fromDate.value), toDateValue(toDate.value)];
  showPeriodPicker.value = true;
}

function onPeriodConfirm(value: Date | Date[]): void {
  showPeriodPicker.value = false;
  const list = Array.isArray(value) ? value : [value, value];
  const start = list[0];
  const end = list[list.length - 1] ?? start;
  if (start && end) {
    applyRange(start, end);
  }
}

function openAsOfPicker(): void {
  asOfDraft.value = toDateValue(toDate.value);
  showAsOfPicker.value = true;
}

function onAsOfConfirm(value: Date | Date[]): void {
  showAsOfPicker.value = false;
  const date = Array.isArray(value) ? value[0] : value;
  if (!date) {
    return;
  }
  toDate.value = dateOnly(date);
  void loadAll();
}

function openExpensePicker(): void {
  expenseDraft.value = toDateValue(expenseDate.value || toDate.value);
  showExpensePicker.value = true;
}

function onExpenseConfirm(value: Date | Date[]): void {
  showExpensePicker.value = false;
  const date = Array.isArray(value) ? value[0] : value;
  if (!date) {
    return;
  }
  expenseDate.value = dateOnly(date);
}

const income = ref<IncomeStatementDto | null>(null);
const balance = ref<BalanceSheetDto | null>(null);
const cashFlow = ref<CashFlowDto | null>(null);

const showExpense = ref(false);
const expenseName = ref('');
const expenseAmount = ref('');
const expenseDate = ref('');
const expenseNote = ref('');
const expenseLoading = ref(false);

const canManageFinance = computed(() => auth.can('finance'));

function initDates(): void {
  const now = new Date();
  fromDate.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  toDate.value = dateOnly(now);
  expenseDate.value = dateOnly(now);
}

async function loadAll(): Promise<void> {
  if (!canManageFinance.value) {
    loading.value = false;
    return;
  }
  if (fromDate.value > toDate.value) {
    showFailToast('Start date must not be after end date');
    return;
  }

  loading.value = true;
  try {
    [income.value, balance.value, cashFlow.value] = await Promise.all([
      getIncomeStatement({ from: fromDate.value, to: toDate.value }),
      getBalanceSheet(toDate.value),
      getCashFlow({ from: fromDate.value, to: toDate.value }),
    ]);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

function openExpense(): void {
  expenseName.value = '';
  expenseAmount.value = '';
  expenseNote.value = '';
  expenseDate.value = toDate.value || dateOnly(new Date());
  showExpense.value = true;
}

async function saveExpense(): Promise<void> {
  const name = expenseName.value.trim();
  const amountFen = Number(expenseAmount.value);
  if (!name) {
    showFailToast('Please enter an expense name');
    return;
  }
  if (!Number.isInteger(amountFen) || amountFen <= 0) {
    showFailToast('Amount must be a positive integer (MMK)');
    return;
  }
  if (!expenseDate.value) {
    showFailToast('Please select an expense date');
    return;
  }

  expenseLoading.value = true;
  try {
    await createExpense({
      name,
      amountFen,
      date: expenseDate.value,
      note: expenseNote.value.trim() || undefined,
    });
    showExpense.value = false;
    showSuccessToast('Expense saved');
    await loadAll();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    expenseLoading.value = false;
  }
}

function exportActive(): void {
  if (activeTab.value === 'income' && income.value) {
    exportIncome();
  } else if (activeTab.value === 'balance' && balance.value) {
    exportBalance();
  } else if (activeTab.value === 'cash' && cashFlow.value) {
    exportCashFlow();
  }
}

function exportIncome(): void {
  if (!income.value) return;
  const rows: (string | number)[][] = [
    ['Income statement', `${fromDate.value} to ${toDate.value}`],
    ['Gross sales', income.value.grossRevenueFen],
    ['Refunds', -income.value.refundRevenueFen],
    ['Net revenue', income.value.revenueFen],
    ['Cost of goods sold', income.value.cogsFen],
    ['Gross profit', income.value.grossProfitFen],
    ['Operating expenses', income.value.expensesFen],
    ['Net profit', income.value.netProfitFen],
    ['Orders', income.value.orderCount],
    ['Refunds count', income.value.refundCount],
    [],
    ['Revenue by channel'],
    ...Object.entries(income.value.revenueByChannel).map(([channel, amount]) => [
      CHANNEL_LABELS[channel as PayChannel] ?? channel,
      amount,
    ]),
    [],
    ['Expenses'],
    ['Date', 'Name', 'Amount', 'Note'],
    ...income.value.expenses.map((item) => [
      formatReportDate(item.date),
      item.name,
      item.amountFen,
      item.note ?? '',
    ]),
  ];
  downloadCsv(`income-statement_${fromDate.value}_${toDate.value}.csv`, rows);
}

function exportBalance(): void {
  if (!balance.value) return;
  const rows: (string | number)[][] = [
    ['Balance sheet', formatReportDate(balance.value.asOf)],
    ['Cash & equivalents', balance.value.cashFen],
    ['Inventory', balance.value.inventoryFen],
    ['Total assets', balance.value.totalAssetsFen],
    ['Accounts payable', balance.value.accountsPayableFen],
    ['Total liabilities', balance.value.totalLiabilitiesFen],
    ["Owner's equity", balance.value.ownerEquityFen],
    [],
    ['Cash breakdown'],
    ['Collections', balance.value.cashBreakdown.collectionsFen],
    ['Refunds', balance.value.cashBreakdown.refundsFen],
    ['Purchases', balance.value.cashBreakdown.purchasesFen],
    ['Expenses', balance.value.cashBreakdown.expensesFen],
  ];
  downloadCsv(`balance-sheet_${formatReportDate(balance.value.asOf)}.csv`, rows);
}

function exportCashFlow(): void {
  if (!cashFlow.value) return;
  const rows: (string | number)[][] = [
    ['Cash flow', `${fromDate.value} to ${toDate.value}`],
    ['Operating inflow', cashFlow.value.operatingInflowFen],
    ['Refund outflow', -cashFlow.value.refundOutflowFen],
    ['Purchase outflow', -cashFlow.value.purchaseOutflowFen],
    ['Expense outflow', -cashFlow.value.expenseOutflowFen],
    ['Net cash flow', cashFlow.value.netCashFlowFen],
    [],
    ['Inflow by channel'],
    ...Object.entries(cashFlow.value.inflowByChannel).map(([channel, amount]) => [
      CHANNEL_LABELS[channel as PayChannel] ?? channel,
      amount,
    ]),
    [],
    ['Refund by channel'],
    ...Object.entries(cashFlow.value.refundByChannel).map(([channel, amount]) => [
      CHANNEL_LABELS[channel as PayChannel] ?? channel,
      amount,
    ]),
  ];
  downloadCsv(`cash-flow_${fromDate.value}_${toDate.value}.csv`, rows);
}

onMounted(() => {
  initDates();
  void loadAll();
});
</script>

<template>
  <div class="page finance page--narrow">
    <header class="finance__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="router.back()"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="finance__appbar-title">
        <h1>Finance</h1>
        <span>{{
          activeTab === 'balance'
            ? `As of ${toLabel}`
            : `${fromLabel} – ${toLabel}`
        }}</span>
      </div>
      <button
        v-if="canManageFinance && (income || balance || cashFlow)"
        type="button"
        class="m3-icon-btn"
        aria-label="Export report"
        @click="exportActive"
      >
        <span class="md-icon">download</span>
      </button>
    </header>

    <main v-if="canManageFinance" class="finance__main">
      <section class="finance__range-card">
        <button
          v-if="activeTab !== 'balance'"
          type="button"
          class="finance__range-field"
          aria-label="Change the start of the reporting period"
          @click="openPeriodPicker"
        >
          <span class="finance__range-label">From</span>
          <span class="finance__range-value">{{ fromLabel }}</span>
        </button>
        <span v-if="activeTab !== 'balance'" class="finance__range-dash">→</span>
        <button
          type="button"
          class="finance__range-field"
          :aria-label="
            activeTab === 'balance'
              ? 'Change the balance date'
              : 'Change the end of the reporting period'
          "
          @click="activeTab === 'balance' ? openAsOfPicker() : openPeriodPicker()"
        >
          <span class="finance__range-label">{{
            activeTab === 'balance' ? 'As of' : 'To'
          }}</span>
          <span class="finance__range-value">{{ toLabel }}</span>
        </button>
      </section>

      <div v-if="activeTab !== 'balance'" class="finance__presets">
        <button
          v-for="preset in periodPresets"
          :key="preset.label"
          type="button"
          class="finance__preset"
          @click="applyPreset(preset)"
        >
          {{ preset.label }}
        </button>
      </div>

      <div class="m3-tabs finance__tabs">
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': activeTab === 'income' }"
          @click="activeTab = 'income'"
        >
          Income
        </button>
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': activeTab === 'balance' }"
          @click="activeTab = 'balance'"
        >
          Balance
        </button>
        <button
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': activeTab === 'cash' }"
          @click="activeTab = 'cash'"
        >
          Cash flow
        </button>
      </div>

      <div v-if="loading" class="finance__loading">
        <p class="md-support">Loading report…</p>
      </div>

      <template v-else-if="activeTab === 'income' && income">
        <section
          class="finance__hero"
          :class="{ 'finance__hero--negative': income.netProfitFen < 0 }"
        >
          <span class="finance__hero-label">Net profit</span>
          <span class="finance__hero-value">
            {{ formatMoney(income.netProfitFen) }}
          </span>
          <span class="finance__hero-meta">
            {{ income.orderCount }} order(s) · {{ income.refundCount }} refund(s)
          </span>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Profit &amp; loss</h2>
          <div class="finance__rows">
            <div class="finance__row">
              <span>Gross sales</span>
              <span>{{ formatMoney(income.grossRevenueFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Refunds</span>
              <span class="finance__negative">
                − {{ formatMoney(income.refundRevenueFen) }}
              </span>
            </div>
            <div class="finance__row finance__row--strong">
              <span>Net revenue</span>
              <span>{{ formatMoney(income.revenueFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Cost of goods sold</span>
              <span class="finance__negative">
                − {{ formatMoney(income.cogsFen) }}
              </span>
            </div>
            <div class="finance__row">
              <span>Gross profit</span>
              <span>{{ formatMoney(income.grossProfitFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Operating expenses</span>
              <span class="finance__negative">
                − {{ formatMoney(income.expensesFen) }}
              </span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Revenue by channel</h2>
          <div class="finance__rows">
            <div
              v-for="(amount, channel) in income.revenueByChannel"
              :key="channel"
              class="finance__row"
            >
              <span class="finance__channel">
                <span class="md-icon md-icon--sm">{{ channelIcon(channel) }}</span>
                {{ CHANNEL_LABELS[channel as PayChannel] }}
              </span>
              <span>{{ formatMoney(amount) }}</span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <div class="finance__card-head">
            <h2 class="finance__card-title">Expenses</h2>
            <button
              type="button"
              class="m3-btn m3-btn--tonal m3-btn--small"
              @click="openExpense"
            >
              <span class="md-icon md-icon--sm">add</span>
              Add
            </button>
          </div>
          <div v-if="income.expenses.length" class="finance__rows">
            <div
              v-for="item in income.expenses"
              :key="item.id"
              class="finance__row finance__row--stacked"
            >
              <span class="finance__expense-name">{{ item.name }}</span>
              <span class="finance__expense-meta">
                {{ formatDateLabel(formatReportDate(item.date))
                }}{{ item.note ? ` · ${item.note}` : '' }}
              </span>
              <span class="finance__expense-amount">
                {{ formatMoney(item.amountFen) }}
              </span>
            </div>
          </div>
          <p v-else class="finance__empty-row">No expenses in this period</p>
        </section>

        <p class="finance__note">
          Costs use the current product cost; historical cost snapshots are not
          kept.
        </p>
      </template>

      <template v-else-if="activeTab === 'balance' && balance">
        <section class="finance__hero">
          <span class="finance__hero-label">Total assets</span>
          <span class="finance__hero-value">
            {{ formatMoney(balance.totalAssetsFen) }}
          </span>
          <span class="finance__hero-meta">
            As of {{ formatDateLabel(formatReportDate(balance.asOf)) }}
          </span>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Assets</h2>
          <div class="finance__rows">
            <div class="finance__row">
              <span>Cash &amp; equivalents</span>
              <span>{{ formatMoney(balance.cashFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Inventory</span>
              <span>{{ formatMoney(balance.inventoryFen) }}</span>
            </div>
            <div class="finance__row finance__row--strong">
              <span>Total assets</span>
              <span>{{ formatMoney(balance.totalAssetsFen) }}</span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Liabilities</h2>
          <div class="finance__rows">
            <div class="finance__row">
              <span>Accounts payable</span>
              <span>{{ formatMoney(balance.accountsPayableFen) }}</span>
            </div>
            <div class="finance__row finance__row--strong">
              <span>Total liabilities</span>
              <span>{{ formatMoney(balance.totalLiabilitiesFen) }}</span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Equity</h2>
          <div class="finance__rows">
            <div class="finance__row finance__row--strong">
              <span>Owner's equity</span>
              <span
                :class="{ finance__negative: balance.ownerEquityFen < 0 }"
              >
                {{ formatMoney(balance.ownerEquityFen) }}
              </span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Cash breakdown</h2>
          <div class="finance__rows">
            <div class="finance__row">
              <span>Collections</span>
              <span>{{ formatMoney(balance.cashBreakdown.collectionsFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Refunds</span>
              <span class="finance__negative">
                − {{ formatMoney(balance.cashBreakdown.refundsFen) }}
              </span>
            </div>
            <div class="finance__row">
              <span>Paid purchases</span>
              <span class="finance__negative">
                − {{ formatMoney(balance.cashBreakdown.purchasesFen) }}
              </span>
            </div>
            <div class="finance__row">
              <span>Expenses</span>
              <span class="finance__negative">
                − {{ formatMoney(balance.cashBreakdown.expensesFen) }}
              </span>
            </div>
          </div>
        </section>

        <p class="finance__note">
          Inventory is valued at current cost. Unfinished purchase orders are
          shown as accounts payable. Opening balances and capital contributions
          are not tracked.
        </p>
      </template>

      <template v-else-if="activeTab === 'cash' && cashFlow">
        <section
          class="finance__hero"
          :class="{ 'finance__hero--negative': cashFlow.netCashFlowFen < 0 }"
        >
          <span class="finance__hero-label">Net cash flow</span>
          <span class="finance__hero-value">
            {{ formatMoney(cashFlow.netCashFlowFen) }}
          </span>
          <span class="finance__hero-meta">
            {{ fromDate }} → {{ toDate }}
          </span>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Operating cash flow</h2>
          <div class="finance__rows">
            <div class="finance__row">
              <span>Collections</span>
              <span>{{ formatMoney(cashFlow.operatingInflowFen) }}</span>
            </div>
            <div class="finance__row">
              <span>Refunds</span>
              <span class="finance__negative">
                − {{ formatMoney(cashFlow.refundOutflowFen) }}
              </span>
            </div>
            <div class="finance__row">
              <span>Paid purchases</span>
              <span class="finance__negative">
                − {{ formatMoney(cashFlow.purchaseOutflowFen) }}
              </span>
            </div>
            <div class="finance__row">
              <span>Expenses</span>
              <span class="finance__negative">
                − {{ formatMoney(cashFlow.expenseOutflowFen) }}
              </span>
            </div>
            <div class="finance__row finance__row--strong">
              <span>Net cash flow</span>
              <span
                :class="{ finance__negative: cashFlow.netCashFlowFen < 0 }"
              >
                {{ formatMoney(cashFlow.netCashFlowFen) }}
              </span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Collections by channel</h2>
          <div class="finance__rows">
            <div
              v-for="(amount, channel) in cashFlow.inflowByChannel"
              :key="channel"
              class="finance__row"
            >
              <span class="finance__channel">
                <span class="md-icon md-icon--sm">{{ channelIcon(channel) }}</span>
                {{ CHANNEL_LABELS[channel as PayChannel] }}
              </span>
              <span>{{ formatMoney(amount) }}</span>
            </div>
          </div>
        </section>

        <section class="finance__card">
          <h2 class="finance__card-title">Refunds by channel</h2>
          <div class="finance__rows">
            <div
              v-for="(amount, channel) in cashFlow.refundByChannel"
              :key="channel"
              class="finance__row"
            >
              <span class="finance__channel">
                <span class="md-icon md-icon--sm">{{ channelIcon(channel) }}</span>
                {{ CHANNEL_LABELS[channel as PayChannel] }}
              </span>
              <span>{{ formatMoney(amount) }}</span>
            </div>
          </div>
        </section>

        <p class="finance__note">
          Purchase payments use the purchase order creation date. Unfinished
          purchases are not included here; they are reported as accounts payable.
        </p>
      </template>
    </main>

    <div v-else class="finance__denied">
      <span class="md-icon finance__denied-icon">lock</span>
      <h2>Finance access required</h2>
      <p class="md-support">
        Ask a manager to grant Finance permission to this account.
      </p>
    </div>

    <van-popup v-model:show="showExpense" position="bottom" round>
      <div class="expense" v-sheet-drag="() => (showExpense = false)">
        <span class="expense__handle" />
        <div class="expense__title">Add expense</div>
        <label class="m3-field expense__field">
          <span class="m3-field__icon material-symbols-rounded">notes</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Name</span>
            <input
              v-model="expenseName"
              class="m3-field__input"
              type="text"
              maxlength="80"
              placeholder="e.g. Rent, utilities"
            />
          </span>
        </label>
        <label class="m3-field expense__field">
          <span class="m3-field__icon material-symbols-rounded">payments</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Amount (MMK)</span>
            <input
              v-model="expenseAmount"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="Integer amount"
            />
          </span>
        </label>
        <button
          type="button"
          class="m3-field expense__field expense__date-field"
          @click="openExpensePicker"
        >
          <span class="m3-field__icon material-symbols-rounded"
            >calendar_today</span
          >
          <span class="m3-field__body">
            <span class="m3-field__label">Date</span>
            <span class="m3-field__input expense__date-value">{{
              expenseDateLabel
            }}</span>
          </span>
          <span class="md-icon expense__date-chevron">expand_more</span>
        </button>
        <label class="m3-field expense__field">
          <span class="m3-field__icon material-symbols-rounded">description</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Note</span>
            <input
              v-model="expenseNote"
              class="m3-field__input"
              type="text"
              maxlength="255"
              placeholder="Optional"
            />
          </span>
        </label>
        <div class="expense__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showExpense = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="expenseLoading"
            @click="saveExpense"
          >
            {{ expenseLoading ? 'Saving…' : 'Save expense' }}
          </button>
        </div>
      </div>
    </van-popup>

    <!-- 日期选择改用 M3 / iOS 风格的底部日历：Safari 的原生 date 控件
         会跟随设备语言显示「2026年12月1日」，且触控区只有几十像素。 -->
    <van-calendar
      v-model:show="showPeriodPicker"
      type="range"
      :min-date="calendarMin"
      :max-date="calendarMax"
      :default-date="periodDraft"
      :allow-same-day="true"
      :show-subtitle="false"
      title="Reporting period"
      confirm-text="Done"
      @confirm="onPeriodConfirm"
    >
      <template #month-title="{ date }">
        <span class="finance__month">{{ formatMonthLabel(date) }}</span>
      </template>
    </van-calendar>

    <van-calendar
      v-model:show="showAsOfPicker"
      :min-date="calendarMin"
      :max-date="calendarMax"
      :default-date="asOfDraft"
      :show-subtitle="false"
      title="Balance as of"
      confirm-text="Done"
      @confirm="onAsOfConfirm"
    >
      <template #month-title="{ date }">
        <span class="finance__month">{{ formatMonthLabel(date) }}</span>
      </template>
    </van-calendar>

    <van-calendar
      v-model:show="showExpensePicker"
      :min-date="calendarMin"
      :max-date="calendarMax"
      :default-date="expenseDraft"
      :show-subtitle="false"
      title="Expense date"
      confirm-text="Done"
      @confirm="onExpenseConfirm"
    >
      <template #month-title="{ date }">
        <span class="finance__month">{{ formatMonthLabel(date) }}</span>
      </template>
    </van-calendar>
  </div>
</template>

<style scoped>
.finance {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.finance__nav-action {
  color: var(--cobra-primary);
  font-size: 0.875rem;
}

.finance__range {
  display: flex;
  gap: 12px;
  padding: 12px 16px;
}

.finance__range label {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  color: var(--cobra-text-muted);
  font-size: 0.75rem;
}

.finance__range input,
.expense__date {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--cobra-border);
  border-radius: 8px;
  background: #fff;
  color: var(--cobra-text);
  font-size: 0.875rem;
}

.finance__loading {
  display: flex;
  justify-content: center;
  padding: 48px 0;
}

.finance__value {
  font-weight: 600;
  color: var(--cobra-primary);
}

.finance__value--negative {
  color: #c0392b;
}

.finance__actions {
  padding: 16px;
}

.finance__note {
  padding: 12px 16px 0;
  color: var(--cobra-text-muted);
  font-size: 0.75rem;
  line-height: 1.5;
}

.expense {
  padding: 20px 0 calc(16px + var(--cobra-safe-bottom));
}

/* 日期字段是按钮，不是原生 input：点击打开日历弹层。 */
.expense__date-field {
  width: 100%;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.expense__date-field:active {
  border-color: var(--md-primary);
}

.expense__date-value {
  display: block;
  line-height: 1.625rem;
}

.expense__date-chevron {
  margin-left: auto;
  color: var(--md-on-surface-variant);
}

.expense__title {
  padding: 0 16px 12px;
  font-size: 1rem;
  font-weight: 600;
}

.expense__date {
  border: none;
  padding: 0;
}

.expense__actions {
  display: flex;
  gap: 10px;
  padding: 16px;
}
</style>

<style scoped>
.finance {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.finance__appbar {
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

.finance__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.finance__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.finance__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.finance__main {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 4px 16px 24px;
}

.finance__range-card {
  display: flex;
  align-items: stretch;
  gap: 6px;
  margin-top: 4px;
  padding: 8px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.finance__range-field {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  justify-content: center;
  gap: 2px;
  min-height: 52px;
  padding: 6px 12px;
  border: 1px solid var(--md-outline-variant);
  border-radius: var(--md-shape-sm);
  background: var(--md-surface);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--md-duration-short) var(--md-ease-standard),
    border-color var(--md-duration-short) var(--md-ease-standard);
}

.finance__range-field:active {
  background: var(--md-secondary-container);
  border-color: var(--md-primary);
}

.finance__range-field:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 2px;
}

.finance__range-label {
  color: var(--md-on-surface-variant);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
}

.finance__range-value {
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.25;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

.finance__range-dash {
  align-self: center;
  color: var(--md-on-surface-variant);
  font-size: 0.875rem;
}

/* 快捷区间：把常见口径变成一次点击，省掉逐日翻日历。
   四个等宽胶囊在 375pt 屏内一行放得下，不必横向滑动。 */
.finance__presets {
  display: flex;
  gap: 8px;
  padding: 10px 0 0;
}

.finance__preset {
  flex: 1 1 0;
  min-width: 0;
  max-width: 180px;
  min-height: 40px;
  padding: 0 8px;
  border: 1px solid var(--md-outline-variant);
  border-radius: var(--md-shape-full);
  background: transparent;
  color: var(--md-on-surface-variant);
  font-family: inherit;
  font-size: 0.75rem;
  font-weight: 500;
  white-space: nowrap;
  cursor: pointer;
}

.finance__preset:active {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.finance__preset:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 2px;
}

/* 日历分月标题 */
.finance__month {
  color: var(--md-on-surface);
  font-size: 1rem;
  font-weight: 600;
  letter-spacing: 0;
}

.finance__tabs {
  margin: 10px -16px 12px;
  padding: 0 16px;
  background: var(--md-surface);
}

.finance__loading {
  display: flex;
  justify-content: center;
  padding: 64px 0;
  color: var(--md-on-surface-variant);
}

.finance__loading .md-support {
  margin: 0;
}

.finance__hero {
  display: flex;
  flex-direction: column;
  padding: 18px 20px;
  border-radius: var(--md-shape-xl);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.finance__hero--negative {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.finance__hero-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  opacity: 0.75;
}

.finance__hero-value {
  margin-top: 2px;
  font-size: 2.125rem;
  line-height: 2.5rem;
  font-weight: 600;
}

.finance__hero-meta {
  margin-top: 4px;
  font-size: 0.75rem;
  opacity: 0.8;
}

.finance__card {
  margin-top: 12px;
  padding: 16px 16px 4px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.finance__card-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-bottom: 4px;
}

.finance__card-title {
  margin: 0 0 8px;
  font-size: 0.8125rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  color: var(--md-on-surface-variant);
}

.finance__card-head .finance__card-title {
  margin-bottom: 0;
}

.finance__rows {
  display: flex;
  flex-direction: column;
}

.finance__row {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 16px;
  padding: 10px 0;
  border-bottom: 1px solid var(--md-outline-variant);
  font-size: 0.875rem;
}

.finance__row:last-child {
  border-bottom: 0;
}

.finance__row--strong {
  font-weight: 600;
}

.finance__row--strong span:last-child {
  font-size: 1rem;
}

.finance__row--stacked {
  flex-wrap: wrap;
}

.finance__channel {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--md-on-surface-variant);
}

.finance__negative {
  color: var(--md-error);
}

.finance__expense-name {
  flex: 1;
  min-width: 0;
  font-weight: 500;
}

.finance__expense-amount {
  flex: 0 0 auto;
  font-weight: 600;
}

.finance__expense-meta {
  flex-basis: 100%;
  order: 3;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.finance__empty-row {
  margin: 0;
  padding: 16px 0;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.finance__note {
  margin: 12px 2px 0;
  padding: 0;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.5;
}

.finance__denied {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px 24px;
  text-align: center;
}

.finance__denied-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 38px;
  margin-bottom: 8px;
}

.finance__denied h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.finance__denied .md-support {
  margin: 0;
  max-width: 320px;
}

.expense {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
  max-height: 88vh;
  overflow-y: auto;
}

.expense__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.expense__title {
  margin-bottom: 14px;
  font-size: 1.375rem;
  font-weight: 500;
}

.expense__field {
  margin: 0 0 10px;
  padding: 0 16px;
  min-height: 56px;
}

.expense__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 16px;
  padding: 0;
}

@media (min-width: 1024px) {
  .finance__appbar {
    padding: 8px 24px;
  }

  .finance__main {
    padding-top: 8px;
  }

  .finance__card {
    padding: 18px 20px 6px;
  }

  /* 桌面不把四个胶囊拉成等宽长条，保持紧凑并靠左。 */
  .finance__presets {
    justify-content: flex-start;
  }

  .finance__preset {
    flex: 0 0 auto;
    padding: 0 18px;
    font-size: 0.8125rem;
  }

  .expense {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>
