<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import type { ActionSheetAction } from 'vant';
import {
  showFailToast,
  showSuccessToast,
} from 'vant';

import {
  getInventory,
  getStockLogs,
  stockCheck,
  stockIn,
  stockOut,
  type InventoryItemDto,
  type StockLogDto,
  type StockLogType,
} from '@/api/inventory';
import { useAuthStore } from '@/stores/auth';
import { formatMoney } from '@/utils/money';

const PAGE_SIZE = 100;

const LOG_TYPE_LABEL: Record<StockLogType, string> = {
  purchase_in: 'Purchase in',
  manual_in: 'Manual in',
  manual_out: 'Manual out',
  sale_out: 'Sale out',
  check: 'Check',
  refund_in: 'Refund in',
};

const auth = useAuthStore();
const router = useRouter();

const isManager = computed(() => auth.role === 'manager');

const keyword = ref('');
const lowStockOnly = ref(false);
const items = ref<InventoryItemDto[]>([]);
const loading = ref(false);

const selected = ref<InventoryItemDto | null>(null);
const showActions = ref(false);

// Stock in / out / check forms
const showIn = ref(false);
const inQty = ref('');
const inCost = ref('');
const showOut = ref(false);
const outQty = ref('');
const showCheck = ref(false);
const checkQty = ref('');
const saving = ref(false);

// Stock logs
const showLogs = ref(false);
const logs = ref<StockLogDto[]>([]);
const logsLoading = ref(false);

const actions = computed<ActionSheetAction[]>(() => {
  const list: ActionSheetAction[] = [];
  if (isManager.value) {
    list.push({ name: 'Stock in' }, { name: 'Stock out' }, { name: 'Stock check' });
  }
  list.push({ name: 'Stock logs' });
  if (isManager.value) {
    list.push({ name: 'Add to purchase' });
  }
  return list;
});

async function load(): Promise<void> {
  loading.value = true;
  try {
    const res = await getInventory({
      keyword: keyword.value.trim() || undefined,
      lowStock: lowStockOnly.value || undefined,
      page: 1,
      pageSize: PAGE_SIZE,
    });
    items.value = res.items;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

let searchTimer: ReturnType<typeof setTimeout> | undefined;
watch(keyword, () => {
  if (searchTimer) {
    clearTimeout(searchTimer);
  }
  searchTimer = setTimeout(() => {
    void load();
  }, 350);
});

watch(lowStockOnly, () => {
  void load();
});

onMounted(() => {
  void load();
});

function openActions(item: InventoryItemDto): void {
  selected.value = item;
  showActions.value = true;
}

function onSelectAction(action: ActionSheetAction): void {
  showActions.value = false;
  const item = selected.value;
  if (!item) {
    return;
  }
  switch (action.name) {
    case 'Stock in':
      inQty.value = '';
      inCost.value = String(item.costFen);
      showIn.value = true;
      break;
    case 'Stock out':
      outQty.value = '';
      showOut.value = true;
      break;
    case 'Stock check':
      checkQty.value = String(item.stock);
      showCheck.value = true;
      break;
    case 'Stock logs':
      void openLogs(item);
      break;
    case 'Add to purchase': {
      // 建议数量 = 安全库存 - 当前库存，至少 1
      const suggested = Math.max(item.safetyStock - item.stock, 1);
      void router.push({
        path: '/purchases',
        query: { productId: String(item.id), qty: String(suggested) },
      });
      break;
    }
    default:
      break;
  }
}

async function submitIn(): Promise<void> {
  const item = selected.value;
  if (!item) {
    return;
  }
  const qty = Number(inQty.value);
  if (!Number.isInteger(qty) || qty <= 0) {
    showFailToast('Enter a valid quantity');
    return;
  }
  const costFen = inCost.value.trim() ? Number(inCost.value) : undefined;
  if (costFen !== undefined && (!Number.isInteger(costFen) || costFen < 0)) {
    showFailToast('Enter a valid cost');
    return;
  }
  saving.value = true;
  try {
    await stockIn({ productId: item.id, qty, costFen });
    showSuccessToast('Stock added');
    showIn.value = false;
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Failed');
  } finally {
    saving.value = false;
  }
}

async function submitOut(): Promise<void> {
  const item = selected.value;
  if (!item) {
    return;
  }
  const qty = Number(outQty.value);
  if (!Number.isInteger(qty) || qty <= 0) {
    showFailToast('Enter a valid quantity');
    return;
  }
  saving.value = true;
  try {
    await stockOut({ productId: item.id, qty });
    showSuccessToast('Stock removed');
    showOut.value = false;
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Failed');
  } finally {
    saving.value = false;
  }
}

async function submitCheck(): Promise<void> {
  const item = selected.value;
  if (!item) {
    return;
  }
  const countedQty = Number(checkQty.value);
  if (!Number.isInteger(countedQty) || countedQty < 0) {
    showFailToast('Enter a valid counted quantity');
    return;
  }
  saving.value = true;
  try {
    await stockCheck({ items: [{ productId: item.id, countedQty }] });
    showSuccessToast('Stock adjusted');
    showCheck.value = false;
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Failed');
  } finally {
    saving.value = false;
  }
}

async function openLogs(item: InventoryItemDto): Promise<void> {
  logs.value = [];
  showLogs.value = true;
  logsLoading.value = true;
  try {
    const res = await getStockLogs({ productId: item.id, page: 1, pageSize: 50 });
    logs.value = res.items;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    logsLoading.value = false;
  }
}

function formatTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString();
}

function goBack(): void {
  void router.back();
}
</script>

<template>
  <div class="page inventory page--narrow">
    <van-nav-bar title="Inventory" left-arrow @click-left="goBack" />

    <van-search
      v-model="keyword"
      placeholder="Search name or barcode"
      shape="round"
    />

    <van-cell-group inset class="inventory__filter">
      <van-cell title="Low stock only" center>
        <template #right-icon>
          <van-switch v-model="lowStockOnly" size="22" />
        </template>
      </van-cell>
    </van-cell-group>

    <van-cell-group inset class="inventory__list">
      <van-cell
        v-for="item in items"
        :key="item.id"
        :class="{ 'inventory__cell--low': item.lowStock }"
        is-link
        @click="openActions(item)"
      >
        <template #title>
          <span class="inventory__name">{{ item.name }}</span>
          <van-tag v-if="item.lowStock" type="danger" class="inventory__badge">
            Low
          </van-tag>
        </template>
        <template #label>
          <span>{{ item.category?.name || 'Uncategorized' }}</span>
          <span class="inventory__sep">·</span>
          <span>Cost {{ formatMoney(item.costFen) }}</span>
          <span class="inventory__sep">·</span>
          <span>Safety {{ item.safetyStock }}</span>
        </template>
        <template #value>
          <div class="inventory__value">
            <div class="inventory__stock">{{ item.stock }} in stock</div>
            <div class="inventory__worth">{{ formatMoney(item.stockValueFen) }}</div>
          </div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-empty v-if="!loading && items.length === 0" description="No items" />

    <!-- Row actions -->
    <van-action-sheet
      v-model:show="showActions"
      :actions="actions"
      :title="selected?.name"
      cancel-text="Cancel"
      @select="onSelectAction"
    />

    <!-- Stock in -->
    <van-popup v-model:show="showIn" position="bottom" round>
      <div class="sheet">
        <div class="sheet__title">Stock in · {{ selected?.name }}</div>
        <van-cell-group inset>
          <van-field
            v-model="inQty"
            type="digit"
            label="Quantity"
            placeholder="0"
          />
          <van-field
            v-model="inCost"
            type="digit"
            label="Unit cost"
            placeholder="Optional"
          />
        </van-cell-group>
        <div class="sheet__actions">
          <van-button block round type="primary" :loading="saving" @click="submitIn">
            Confirm
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- Stock out -->
    <van-popup v-model:show="showOut" position="bottom" round>
      <div class="sheet">
        <div class="sheet__title">Stock out · {{ selected?.name }}</div>
        <van-cell-group inset>
          <van-field
            v-model="outQty"
            type="digit"
            label="Quantity"
            placeholder="0"
          />
        </van-cell-group>
        <div class="sheet__actions">
          <van-button block round type="primary" :loading="saving" @click="submitOut">
            Confirm
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- Stock check -->
    <van-popup v-model:show="showCheck" position="bottom" round>
      <div class="sheet">
        <div class="sheet__title">Stock check · {{ selected?.name }}</div>
        <div class="sheet__hint">Current stock: {{ selected?.stock }}</div>
        <van-cell-group inset>
          <van-field
            v-model="checkQty"
            type="digit"
            label="Counted"
            placeholder="0"
          />
        </van-cell-group>
        <div class="sheet__actions">
          <van-button
            block
            round
            type="primary"
            :loading="saving"
            @click="submitCheck"
          >
            Confirm
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- Stock logs -->
    <van-popup
      v-model:show="showLogs"
      position="bottom"
      round
      :style="{ maxHeight: '80%' }"
    >
      <div class="sheet">
        <div class="sheet__title">Stock logs · {{ selected?.name }}</div>
        <van-loading v-if="logsLoading" class="sheet__loading" />
        <van-cell-group v-else inset>
          <van-cell
            v-for="log in logs"
            :key="log.id"
            :title="LOG_TYPE_LABEL[log.type]"
            :label="`${formatTime(log.createdAt)} · ${log.operator.name}`"
          >
            <template #value>
              <div class="log__value">
                <span :class="log.qty >= 0 ? 'log__in' : 'log__out'">
                  {{ log.qty >= 0 ? '+' : '' }}{{ log.qty }}
                </span>
                <span class="log__balance">→ {{ log.balance }}</span>
              </div>
            </template>
          </van-cell>
        </van-cell-group>
        <van-empty v-if="!logsLoading && logs.length === 0" description="No logs" />
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.inventory {
  padding-bottom: 24px;
}

.inventory__filter {
  margin-top: 12px;
}

.inventory__list {
  margin-top: 12px;
}

.inventory__name {
  font-weight: 600;
}

.inventory__badge {
  margin-left: 8px;
}

.inventory__sep {
  margin: 0 4px;
}

.inventory__value {
  text-align: right;
}

.inventory__stock {
  font-weight: 600;
  color: var(--cobra-text);
}

.inventory__worth {
  font-size: 12px;
  color: var(--cobra-text-muted);
}

.inventory__cell--low :deep(.van-cell__title) .inventory__name {
  color: var(--cobra-danger, #ee0a24);
}

.sheet {
  padding: 16px 0 24px;
}

.sheet__title {
  padding: 0 16px 12px;
  font-size: 16px;
  font-weight: 600;
}

.sheet__hint {
  padding: 0 16px 8px;
  font-size: 13px;
  color: var(--cobra-text-muted);
}

.sheet__loading {
  padding: 24px;
  text-align: center;
}

.sheet__actions {
  padding: 16px 16px 0;
}

.log__value {
  display: flex;
  gap: 6px;
  align-items: baseline;
  justify-content: flex-end;
}

.log__in {
  color: var(--cobra-primary);
  font-weight: 600;
}

.log__out {
  color: var(--cobra-danger, #ee0a24);
  font-weight: 600;
}

.log__balance {
  font-size: 12px;
  color: var(--cobra-text-muted);
}
</style>
