<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  showFailToast,
  showSuccessToast,
} from 'vant';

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
import { dateOnly, formatReportDate } from '@/utils/date';
import { formatMoney } from '@/utils/money';

const CHANNEL_LABELS: Record<PayChannel, string> = {
  cash: 'Cash',
  kpay: 'Kpay',
  wave: 'Wave',
  trusty: 'Trusty',
};

const router = useRouter();
const auth = useAuthStore();

const activeTab = ref('income');
const loading = ref(false);
const fromDate = ref('');
const toDate = ref('');

const income = ref<IncomeStatementDto | null>(null);
const balance = ref<BalanceSheetDto | null>(null);
const cashFlow = ref<CashFlowDto | null>(null);

const showExpense = ref(false);
const expenseName = ref('');
const expenseAmount = ref('');
const expenseDate = ref('');
const expenseNote = ref('');
const expenseLoading = ref(false);

const isManager = computed(() => auth.role === 'manager');

function initDates(): void {
  const now = new Date();
  fromDate.value = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-01`;
  toDate.value = dateOnly(now);
  expenseDate.value = dateOnly(now);
}

async function loadAll(): Promise<void> {
  if (!isManager.value) {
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
    <van-nav-bar
      title="Finance"
      left-arrow
      @click-left="router.back()"
    >
      <template #right>
        <span
          v-if="isManager && (income || balance || cashFlow)"
          class="finance__nav-action"
          @click="exportActive"
        >
          Export
        </span>
      </template>
    </van-nav-bar>

    <template v-if="isManager">
      <div class="finance__range">
        <label v-if="activeTab !== 'balance'">
          <span>From</span>
          <input v-model="fromDate" type="date" @change="loadAll" />
        </label>
        <label>
          <span>{{ activeTab === 'balance' ? 'As of' : 'To' }}</span>
          <input v-model="toDate" type="date" @change="loadAll" />
        </label>
      </div>

      <van-tabs v-model:active="activeTab" shrink>
        <van-tab title="Income" name="income">
          <van-loading v-if="loading" class="finance__loading" />
          <template v-else-if="income">
            <van-cell-group inset title="Profit & loss">
              <van-cell title="Gross sales" :value="formatMoney(income.grossRevenueFen)" />
              <van-cell
                title="Refunds"
                :value="`- ${formatMoney(income.refundRevenueFen)}`"
              />
              <van-cell title="Net revenue">
                <template #value>
                  <span class="finance__value">
                    {{ formatMoney(income.revenueFen) }}
                  </span>
                </template>
              </van-cell>
              <van-cell
                title="Cost of goods sold"
                :value="`- ${formatMoney(income.cogsFen)}`"
              />
              <van-cell
                title="Gross profit"
                :value="formatMoney(income.grossProfitFen)"
              />
              <van-cell
                title="Operating expenses"
                :value="`- ${formatMoney(income.expensesFen)}`"
              />
              <van-cell title="Net profit">
                <template #value>
                  <span
                    class="finance__value"
                    :class="{ 'finance__value--negative': income.netProfitFen < 0 }"
                  >
                    {{ formatMoney(income.netProfitFen) }}
                  </span>
                </template>
              </van-cell>
              <van-cell
                title="Orders / refunds"
                :value="`${income.orderCount} / ${income.refundCount}`"
              />
            </van-cell-group>

            <van-cell-group inset title="Revenue by channel">
              <van-cell
                v-for="(amount, channel) in income.revenueByChannel"
                :key="channel"
                :title="CHANNEL_LABELS[channel as PayChannel]"
                :value="formatMoney(amount)"
              />
            </van-cell-group>

            <van-cell-group inset title="Expenses">
              <van-cell
                v-for="item in income.expenses"
                :key="item.id"
                :title="item.name"
                :label="`${formatReportDate(item.date)}${item.note ? ` · ${item.note}` : ''}`"
                :value="formatMoney(item.amountFen)"
              />
              <van-cell v-if="income.expenses.length === 0" title="No expenses in this period" />
            </van-cell-group>

            <div class="finance__actions">
              <van-button block plain type="primary" @click="openExpense">
                Add expense
              </van-button>
            </div>
            <p class="finance__note">
              Costs use the current product cost; historical cost snapshots are not kept.
            </p>
          </template>
        </van-tab>

        <van-tab title="Balance" name="balance">
          <van-loading v-if="loading" class="finance__loading" />
          <template v-else-if="balance">
            <van-cell-group inset title="Assets">
              <van-cell title="Cash & equivalents" :value="formatMoney(balance.cashFen)" />
              <van-cell title="Inventory" :value="formatMoney(balance.inventoryFen)" />
              <van-cell title="Total assets">
                <template #value>
                  <span class="finance__value">
                    {{ formatMoney(balance.totalAssetsFen) }}
                  </span>
                </template>
              </van-cell>
            </van-cell-group>

            <van-cell-group inset title="Liabilities">
              <van-cell
                title="Accounts payable"
                :value="formatMoney(balance.accountsPayableFen)"
              />
              <van-cell
                title="Total liabilities"
                :value="formatMoney(balance.totalLiabilitiesFen)"
              />
            </van-cell-group>

            <van-cell-group inset title="Equity">
              <van-cell title="Owner's equity">
                <template #value>
                  <span
                    class="finance__value"
                    :class="{ 'finance__value--negative': balance.ownerEquityFen < 0 }"
                  >
                    {{ formatMoney(balance.ownerEquityFen) }}
                  </span>
                </template>
              </van-cell>
            </van-cell-group>

            <van-cell-group inset title="Cash breakdown">
              <van-cell
                title="Collections"
                :value="formatMoney(balance.cashBreakdown.collectionsFen)"
              />
              <van-cell
                title="Refunds"
                :value="`- ${formatMoney(balance.cashBreakdown.refundsFen)}`"
              />
              <van-cell
                title="Paid purchases"
                :value="`- ${formatMoney(balance.cashBreakdown.purchasesFen)}`"
              />
              <van-cell
                title="Expenses"
                :value="`- ${formatMoney(balance.cashBreakdown.expensesFen)}`"
              />
            </van-cell-group>

            <p class="finance__note">
              As of {{ formatReportDate(balance.asOf) }}. Inventory is valued at current cost.
              Unfinished purchase orders are shown as accounts payable. Opening balances and
              capital contributions are not tracked.
            </p>
          </template>
        </van-tab>

        <van-tab title="Cash flow" name="cash">
          <van-loading v-if="loading" class="finance__loading" />
          <template v-else-if="cashFlow">
            <van-cell-group inset title="Operating cash flow">
              <van-cell
                title="Collections"
                :value="formatMoney(cashFlow.operatingInflowFen)"
              />
              <van-cell
                title="Refunds"
                :value="`- ${formatMoney(cashFlow.refundOutflowFen)}`"
              />
              <van-cell
                title="Paid purchases"
                :value="`- ${formatMoney(cashFlow.purchaseOutflowFen)}`"
              />
              <van-cell
                title="Expenses"
                :value="`- ${formatMoney(cashFlow.expenseOutflowFen)}`"
              />
              <van-cell title="Net cash flow">
                <template #value>
                  <span
                    class="finance__value"
                    :class="{ 'finance__value--negative': cashFlow.netCashFlowFen < 0 }"
                  >
                    {{ formatMoney(cashFlow.netCashFlowFen) }}
                  </span>
                </template>
              </van-cell>
            </van-cell-group>

            <van-cell-group inset title="Collections by channel">
              <van-cell
                v-for="(amount, channel) in cashFlow.inflowByChannel"
                :key="channel"
                :title="CHANNEL_LABELS[channel as PayChannel]"
                :value="formatMoney(amount)"
              />
            </van-cell-group>

            <van-cell-group inset title="Refunds by channel">
              <van-cell
                v-for="(amount, channel) in cashFlow.refundByChannel"
                :key="channel"
                :title="CHANNEL_LABELS[channel as PayChannel]"
                :value="formatMoney(amount)"
              />
            </van-cell-group>

            <p class="finance__note">
              Purchase payments use the purchase order creation date. Unfinished purchases
              are not included here; they are reported as accounts payable.
            </p>
          </template>
        </van-tab>
      </van-tabs>
    </template>

    <van-empty v-else description="Manager access only" />

    <van-popup v-model:show="showExpense" position="bottom" round>
      <div class="expense">
        <div class="expense__title">Add expense</div>
        <van-cell-group inset>
          <van-field
            v-model="expenseName"
            label="Name"
            placeholder="e.g. Rent, utilities"
            maxlength="80"
          />
          <van-field
            v-model="expenseAmount"
            label="Amount"
            type="number"
            placeholder="MMK, integer"
          />
          <van-field label="Date">
            <template #input>
              <input v-model="expenseDate" type="date" class="expense__date" />
            </template>
          </van-field>
          <van-field
            v-model="expenseNote"
            label="Note"
            type="textarea"
            rows="2"
            maxlength="255"
            placeholder="Optional"
          />
        </van-cell-group>
        <div class="expense__actions">
          <van-button block plain @click="showExpense = false">Cancel</van-button>
          <van-button
            block
            type="primary"
            :loading="expenseLoading"
            @click="saveExpense"
          >
            Save
          </van-button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.finance {
  padding-bottom: calc(16px + var(--cobra-safe-bottom));
}

.finance__nav-action {
  color: var(--cobra-primary);
  font-size: 14px;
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
  font-size: 12px;
}

.finance__range input,
.expense__date {
  width: 100%;
  padding: 8px;
  border: 1px solid var(--cobra-border);
  border-radius: 8px;
  background: #fff;
  color: var(--cobra-text);
  font-size: 14px;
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
  font-size: 12px;
  line-height: 1.5;
}

.expense {
  padding: 20px 0 calc(16px + var(--cobra-safe-bottom));
}

.expense__title {
  padding: 0 16px 12px;
  font-size: 16px;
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
