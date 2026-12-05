<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  getInventory,
  getStockCheck,
  getStockChecks,
  getStockLogs,
  stockCheck,
  stockIn,
  stockOut,
  type InventoryItemDto,
  type StockCheckSheetDto,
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

const canAdjustStock = computed(() => auth.can('inventory'));
const canPurchase = computed(() => auth.can('purchases'));

const keyword = ref('');
const lowStockOnly = ref(false);
const items = ref<InventoryItemDto[]>([]);
const loading = ref(false);

const totalWorthFen = computed(() =>
  items.value.reduce((sum, item) => sum + item.stockValueFen, 0),
);

const lowCount = computed(
  () => items.value.filter((item) => item.lowStock).length,
);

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
const checkNote = ref('');
const saving = ref(false);

// 盘点差异单（确认后的单据 + 历史列表）
const showSheet = ref(false);
const sheet = ref<StockCheckSheetDto | null>(null);
const showChecks = ref(false);
const checks = ref<StockCheckSheetDto[]>([]);
const checksLoading = ref(false);

/** 差异预览：实盘 − 系统，金额按成本价换算（前端仅用于展示，服务端为准） */
const checkPreview = computed(() => {
  const item = selected.value;
  const counted = Number(checkQty.value);
  if (!item || !Number.isInteger(counted) || counted < 0) {
    return null;
  }
  const diffQty = counted - item.stock;
  return { diffQty, varianceFen: diffQty * item.costFen };
});

// Stock logs
const showLogs = ref(false);
const logs = ref<StockLogDto[]>([]);
const logsLoading = ref(false);

type InventoryActionName =
  | 'Stock in'
  | 'Stock out'
  | 'Stock check'
  | 'Stock logs'
  | 'Add to purchase';

interface InventoryAction {
  name: InventoryActionName;
  icon: string;
}

const actions = computed<InventoryAction[]>(() => {
  const list: InventoryAction[] = [];
  if (canAdjustStock.value) {
    list.push(
      { name: 'Stock in', icon: 'add_circle' },
      { name: 'Stock out', icon: 'remove_circle' },
      { name: 'Stock check', icon: 'fact_check' },
    );
  }
  list.push({ name: 'Stock logs', icon: 'history' });
  if (canPurchase.value) {
    list.push({ name: 'Add to purchase', icon: 'local_shipping' });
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

function onSelectAction(action: InventoryAction): void {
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
    const res = await stockCheck({
      items: [{ productId: item.id, countedQty }],
      note: checkNote.value.trim() || undefined,
    });
    showCheck.value = false;
    checkNote.value = '';
    sheet.value = res.check;
    showSheet.value = true;
    showSuccessToast('Stock adjusted');
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Failed');
  } finally {
    saving.value = false;
  }
}

/** 盘点差异单历史 */
async function openChecks(): Promise<void> {
  showChecks.value = true;
  checksLoading.value = true;
  try {
    const res = await getStockChecks(1, 30);
    checks.value = res.items;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    checksLoading.value = false;
  }
}

async function openSheet(check: StockCheckSheetDto): Promise<void> {
  sheet.value = check;
  showChecks.value = false;
  showSheet.value = true;
  if (!check.items) {
    try {
      sheet.value = await getStockCheck(check.id);
    } catch (error) {
      showFailToast(error instanceof Error ? error.message : 'Load failed');
    }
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
    <header class="inventory__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="inventory__appbar-title">
        <h1>Inventory</h1>
        <span>{{ items.length }} product(s) tracked</span>
      </div>
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Refresh inventory"
        :disabled="loading"
        @click="load"
      >
        <span class="md-icon">refresh</span>
      </button>
    </header>

    <main class="inventory__main">
      <div class="inventory__search">
        <span class="md-icon inventory__search-icon">search</span>
        <input
          v-model="keyword"
          type="search"
          class="inventory__search-input"
          placeholder="Search name or barcode"
          aria-label="Search inventory"
        />
      </div>

      <section class="inventory__summary">
        <div class="inventory__summary-main">
          <span class="inventory__summary-label">Stock value</span>
          <span class="inventory__summary-value">
            {{ formatMoney(totalWorthFen) }}
          </span>
        </div>
        <div class="inventory__summary-stats">
          <div>
            <span class="inventory__stat-value">{{ items.length }}</span>
            <span class="inventory__stat-label">Products</span>
          </div>
          <div>
            <span
              class="inventory__stat-value"
              :class="{ 'inventory__stat-value--error': lowCount > 0 }"
            >
              {{ lowCount }}
            </span>
            <span class="inventory__stat-label">Low stock</span>
          </div>
        </div>
      </section>

      <div class="inventory__filters">
        <button
          type="button"
          class="m3-chip"
          :class="{ 'm3-chip--selected': lowStockOnly }"
          @click="lowStockOnly = !lowStockOnly"
        >
          <span class="md-icon md-icon--sm">warning</span>
          Low stock only
        </button>
        <button type="button" class="m3-chip" @click="openChecks">
          <span class="md-icon md-icon--sm">fact_check</span>
          Stock checks
        </button>
      </div>

      <div v-if="items.length" class="inventory__list">
        <button
          v-for="item in items"
          :key="item.id"
          type="button"
          class="inventory__card"
          :class="{ 'inventory__card--low': item.lowStock }"
          @click="openActions(item)"
        >
          <span class="inventory__card-icon">
            <span class="md-icon">inventory_2</span>
          </span>
          <span class="inventory__card-body">
            <span class="inventory__name-row">
              <span class="inventory__name">{{ item.name }}</span>
              <span v-if="item.lowStock" class="inventory__low">Low</span>
            </span>
            <span class="inventory__meta">
              {{ item.category?.name || 'Uncategorized' }} · Safety
              {{ item.safetyStock }}
            </span>
            <span class="inventory__worth">
              {{ formatMoney(item.stockValueFen) }} on hand
            </span>
          </span>
          <span class="inventory__trailing">
            <span class="inventory__stock">{{ item.stock }}</span>
            <span class="inventory__unit">in stock</span>
          </span>
          <span class="md-icon inventory__chevron">more_horiz</span>
        </button>
      </div>

      <div v-if="!loading && items.length === 0" class="inventory__empty">
        <span class="md-icon inventory__empty-icon">inventory_2</span>
        <h2>No items</h2>
        <p class="md-support">Try a different search or clear the filter.</p>
      </div>
    </main>

    <!-- Row actions -->
    <van-popup v-model:show="showActions" position="bottom" round>
      <div class="sheet inventory-sheet" v-sheet-drag="() => (showActions = false)">
        <span class="sheet__handle" />
        <div class="inventory-sheet__head">
          <span class="md-icon inventory-sheet__product-icon">inventory_2</span>
          <div class="inventory-sheet__identity">
            <h2>{{ selected?.name }}</h2>
            <p>
              {{ selected?.stock ?? 0 }} in stock · Safety
              {{ selected?.safetyStock ?? 0 }}
            </p>
          </div>
          <button
            type="button"
            class="inventory-sheet__close"
            aria-label="Close actions"
            @click="showActions = false"
          >
            <span class="md-icon">close</span>
          </button>
        </div>
        <div class="inventory-sheet__actions">
          <button
            v-for="action in actions"
            :key="action.name"
            type="button"
            class="inventory-sheet__action"
            @click="onSelectAction(action)"
          >
            <span class="md-icon inventory-sheet__action-icon">
              {{ action.icon }}
            </span>
            <span class="inventory-sheet__action-label">{{ action.name }}</span>
            <span class="md-icon inventory-sheet__action-chevron">
              chevron_right
            </span>
          </button>
        </div>
        <button
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--block inventory-sheet__cancel"
          @click="showActions = false"
        >
          Cancel
        </button>
      </div>
    </van-popup>

    <!-- Stock in -->
    <van-popup v-model:show="showIn" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showIn = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock in</div>
        <div class="sheet__subtitle">{{ selected?.name }}</div>
        <label class="m3-field sheet__field">
          <span class="m3-field__icon material-symbols-rounded">add</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Quantity</span>
            <input
              v-model="inQty"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="0"
            />
          </span>
        </label>
        <label class="m3-field sheet__field">
          <span class="m3-field__icon material-symbols-rounded"
            >payments</span
          >
          <span class="m3-field__body">
            <span class="m3-field__label">Unit cost (MMK)</span>
            <input
              v-model="inCost"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="Optional"
            />
          </span>
        </label>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showIn = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="submitIn"
          >
            {{ saving ? 'Saving…' : 'Add stock' }}
          </button>
        </div>
      </div>
    </van-popup>

    <!-- Stock out -->
    <van-popup v-model:show="showOut" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showOut = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock out</div>
        <div class="sheet__subtitle">
          {{ selected?.name }} · {{ selected?.stock }} in stock
        </div>
        <label class="m3-field sheet__field">
          <span class="m3-field__icon material-symbols-rounded">remove</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Quantity</span>
            <input
              v-model="outQty"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="0"
            />
          </span>
        </label>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showOut = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="submitOut"
          >
            {{ saving ? 'Saving…' : 'Remove stock' }}
          </button>
        </div>
      </div>
    </van-popup>

    <!-- Stock check -->
    <van-popup v-model:show="showCheck" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showCheck = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock check</div>
        <div class="sheet__subtitle">
          {{ selected?.name }} · system says {{ selected?.stock }}
        </div>
        <label class="m3-field sheet__field">
          <span class="m3-field__icon material-symbols-rounded">fact_check</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Counted quantity</span>
            <input
              v-model="checkQty"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="0"
            />
          </span>
        </label>
        <label class="m3-field sheet__field">
          <span class="m3-field__icon material-symbols-rounded">notes</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Note (optional)</span>
            <input
              v-model="checkNote"
              class="m3-field__input"
              type="text"
              maxlength="255"
              placeholder="Reason for the variance"
            />
          </span>
        </label>
        <div v-if="checkPreview" class="check-preview">
          <span class="check-preview__label">Variance</span>
          <span
            class="check-preview__value"
            :class="{ 'check-preview__value--down': checkPreview.diffQty < 0 }"
          >
            {{ checkPreview.diffQty > 0 ? '+' : '' }}{{ checkPreview.diffQty }}
            · {{ formatMoney(checkPreview.varianceFen) }}
          </span>
        </div>
        <p class="md-support check-preview__support">
          Confirming saves a stock check sheet and sets stock to the counted
          quantity.
        </p>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showCheck = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="submitCheck"
          >
            {{ saving ? 'Saving…' : 'Confirm & save sheet' }}
          </button>
        </div>
      </div>
    </van-popup>

    <!-- Stock check sheet (variance document) -->
    <van-popup v-model:show="showSheet" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showSheet = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock check sheet</div>
        <div v-if="sheet" class="variance">
          <div class="variance__head">
            <span class="variance__no">{{ sheet.checkNo }}</span>
            <span class="variance__meta">
              {{ formatTime(sheet.createdAt) }} · {{ sheet.operator.name }}
            </span>
          </div>
          <div class="variance__totals">
            <div>
              <span class="variance__stat">{{ sheet.itemCount }}</span>
              <span class="variance__label">Counted</span>
            </div>
            <div>
              <span class="variance__stat">{{ sheet.diffCount }}</span>
              <span class="variance__label">With variance</span>
            </div>
            <div>
              <span
                class="variance__stat"
                :class="{ 'variance__stat--down': sheet.varianceFen < 0 }"
              >
                {{ formatMoney(sheet.varianceFen) }}
              </span>
              <span class="variance__label">Variance value</span>
            </div>
          </div>
          <p v-if="sheet.note" class="md-support variance__note">
            {{ sheet.note }}
          </p>
          <ul class="variance__list">
            <li
              v-for="line in sheet.items ?? []"
              :key="line.id ?? line.productId"
              class="variance__row"
            >
              <span class="variance__name">{{ line.productName }}</span>
              <span class="variance__qty">
                {{ line.systemQty }} → {{ line.countedQty }}
              </span>
              <span
                class="variance__diff"
                :class="{ 'variance__diff--down': line.diffQty < 0 }"
              >
                {{ line.diffQty > 0 ? '+' : '' }}{{ line.diffQty }}
              </span>
              <span class="variance__value">
                {{ formatMoney(line.varianceFen) }}
              </span>
            </li>
          </ul>
        </div>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            @click="showSheet = false"
          >
            Done
          </button>
        </div>
      </div>
    </van-popup>

    <!-- Stock check history -->
    <van-popup
      v-model:show="showChecks"
      position="bottom"
      round
      :style="{ maxHeight: '80%' }">
      <div class="sheet sheet--logs" v-sheet-drag="() => (showChecks = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock checks</div>
        <div class="sheet__subtitle">Variance sheets saved on this store</div>
        <div v-if="checksLoading" class="sheet__loading">
          <p class="md-support">Loading…</p>
        </div>
        <div v-else-if="checks.length" class="checklist">
          <button
            v-for="entry in checks"
            :key="entry.id"
            type="button"
            class="checklist__row"
            @click="openSheet(entry)"
          >
            <span class="checklist__body">
              <span class="checklist__no">{{ entry.checkNo }}</span>
              <span class="checklist__meta">
                {{ formatTime(entry.createdAt) }} · {{ entry.operator.name }}
              </span>
            </span>
            <span class="checklist__stats">
              <span class="checklist__count">
                {{ entry.diffCount }}/{{ entry.itemCount }} variance
              </span>
              <span
                class="checklist__value"
                :class="{ 'checklist__value--down': entry.varianceFen < 0 }"
              >
                {{ formatMoney(entry.varianceFen) }}
              </span>
            </span>
            <span class="md-icon md-icon--sm">chevron_right</span>
          </button>
        </div>
        <p v-else class="sheet__empty md-support">No stock checks yet</p>
      </div>
    </van-popup>

    <!-- Stock logs -->
    <van-popup
      v-model:show="showLogs"
      position="bottom"
      round
      :style="{ maxHeight: '80%' }">
      <div class="sheet sheet--logs" v-sheet-drag="() => (showLogs = false)">
        <span class="sheet__handle" />
        <div class="sheet__title">Stock logs</div>
        <div class="sheet__subtitle">{{ selected?.name }}</div>
        <div v-if="logsLoading" class="sheet__loading">
          <p class="md-support">Loading logs…</p>
        </div>
        <div v-else-if="logs.length" class="log-list">
          <div v-for="log in logs" :key="log.id" class="log">
            <span
              class="log__icon md-icon"
              :class="log.qty >= 0 ? 'log__icon--in' : 'log__icon--out'"
            >
              {{ log.qty >= 0 ? 'add' : 'remove' }}
            </span>
            <span class="log__body">
              <span class="log__title">
                {{ LOG_TYPE_LABEL[log.type] }}
              </span>
              <span class="log__meta">
                {{ formatTime(log.createdAt) }} · {{ log.operator.name }}
              </span>
            </span>
            <span class="log__value">
              <span :class="log.qty >= 0 ? 'log__in' : 'log__out'">
                {{ log.qty >= 0 ? '+' : '' }}{{ log.qty }}
              </span>
              <span class="log__balance">→ {{ log.balance }}</span>
            </span>
          </div>
        </div>
        <div v-else class="sheet__empty">
          <span class="md-icon">history</span>
          <p class="md-support">No stock movements yet</p>
        </div>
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
  font-size: 0.75rem;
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
  font-size: 1rem;
  font-weight: 600;
}

.sheet__hint {
  padding: 0 16px 8px;
  font-size: 0.8125rem;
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
  font-size: 0.75rem;
  color: var(--cobra-text-muted);
}
</style>

<style scoped>
.inventory {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.inventory__appbar {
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

.inventory__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.inventory__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.inventory__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.inventory__main {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.inventory__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  padding: 0 16px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
}

.inventory__search-icon {
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.inventory__search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.9375rem;
}

.inventory__summary {
  margin-top: 12px;
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.inventory__summary-label {
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
  letter-spacing: 0.5px;
  opacity: 0.75;
}

.inventory__summary-value {
  display: block;
  margin-top: 2px;
  font-size: 1.75rem;
  line-height: 2.125rem;
  font-weight: 600;
}

.inventory__summary-stats {
  display: flex;
  gap: 24px;
  margin-top: 12px;
}

.inventory__stat-value {
  display: block;
  font-size: 1.25rem;
  line-height: 1.5rem;
  font-weight: 600;
}

.inventory__stat-value--error {
  color: var(--md-error);
}

.inventory__stat-label {
  font-size: 0.75rem;
  text-transform: uppercase;
  letter-spacing: 0.4px;
  opacity: 0.75;
}

.inventory__filters {
  padding: 12px 0 10px;
}

.inventory__filters .m3-chip {
  height: 36px;
  cursor: pointer;
}

.inventory__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.inventory__card {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 14px 14px 14px 16px;
  border: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.inventory__card:hover {
  background: var(--md-surface-container);
}

.inventory__card--low {
  background: var(--md-error-container);
}

.inventory__card-icon {
  flex: 0 0 auto;
  width: 46px;
  height: 46px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  font-size: 24px;
}

.inventory__card--low .inventory__card-icon {
  background: rgba(255, 255, 255, 0.4);
  color: var(--md-on-error-container);
}

.inventory__card-body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.inventory__name-row {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.inventory__name {
  font-size: 1rem;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.inventory__low {
  flex: 0 0 auto;
  padding: 1px 7px;
  border-radius: var(--md-shape-full);
  background: var(--md-error);
  color: var(--md-on-error);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.inventory__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.inventory__worth {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.inventory__card--low .inventory__meta,
.inventory__card--low .inventory__worth {
  color: var(--md-on-error-container);
  opacity: 0.78;
}

.inventory__trailing {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
}

.inventory__stock {
  font-size: 1.375rem;
  line-height: 1.625rem;
  font-weight: 600;
}

.inventory__unit {
  color: var(--md-on-surface-variant);
  font-size: 0.625rem;
  text-transform: uppercase;
  letter-spacing: 0.3px;
}

.inventory__chevron {
  flex: 0 0 auto;
  color: var(--md-outline);
  font-size: 1.125rem;
}

/* 操作列表铺满弹层宽度，只保留标题区的内缩。 */
.inventory-sheet {
  padding: 0 0 calc(12px + var(--cobra-safe-bottom));
}

.inventory-sheet__head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 2px 20px 18px;
  border-bottom: 1px solid var(--md-outline-variant);
}

.inventory-sheet__product-icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 24px;
}

.inventory-sheet__identity {
  flex: 1;
  min-width: 0;
}

.inventory-sheet__identity h2 {
  margin: 0;
  font-size: 1.25rem;
  line-height: 1.2;
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.inventory-sheet__identity p {
  margin: 3px 0 0;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.inventory-sheet__close {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border: 0;
  border-radius: var(--md-shape-full);
  background: transparent;
  color: var(--md-on-surface-variant);
  cursor: pointer;
}

.inventory-sheet__close:hover {
  background: var(--md-surface-container-high);
}

.inventory-sheet__close:focus-visible,
.inventory-sheet__action:focus-visible {
  outline: 2px solid var(--md-primary);
  outline-offset: 2px;
}

.inventory-sheet__actions {
  display: flex;
  flex-direction: column;
  gap: 0;
  margin: 4px 0 12px;
}

.inventory-sheet__action + .inventory-sheet__action {
  border-top: 1px solid var(--md-outline-variant);
}

.inventory-sheet .inventory-sheet__cancel {
  margin: 0 20px;
  width: calc(100% - 40px);
}

.inventory-sheet__action {
  width: 100%;
  min-height: 56px;
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 20px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.9375rem;
  font-weight: 500;
  text-align: left;
  cursor: pointer;
  transition:
    background-color var(--md-duration-short) var(--md-ease-standard),
    transform var(--md-duration-short) var(--md-ease-spring);
}

.inventory-sheet__action:hover {
  background: var(--md-surface-container-high);
}

.inventory-sheet__action:active {
  transform: scale(0.98);
}

.inventory-sheet__action-icon {
  flex: 0 0 auto;
  width: 34px;
  height: 34px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 20px;
}

.inventory-sheet__action-label {
  flex: 1;
  min-width: 0;
}

.inventory-sheet__action-chevron {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
  font-size: 1.125rem;
}

.inventory-sheet__cancel {
  margin-top: 0;
}

.inventory__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.inventory__empty-icon {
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

.inventory__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.inventory__empty .md-support {
  margin: 0;
}

.sheet {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.sheet__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.sheet__title {
  font-size: 1.375rem;
  font-weight: 500;
}

.sheet__subtitle {
  margin: 2px 0 16px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.sheet__field {
  margin: 0 0 10px;
  padding: 0 16px;
  min-height: 56px;
}

.sheet__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 16px;
}

.sheet--logs {
  max-height: 78vh;
  overflow-y: auto;
}

/* 盘点：差异预览与差异单 */
.check-preview {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 12px;
  margin-top: 12px;
  padding: 12px 16px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
}

.check-preview__label {
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.check-preview__value {
  color: var(--md-tertiary);
  font-size: 1rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.check-preview__value--down {
  color: var(--md-error);
}

.check-preview__support {
  margin: 8px 2px 0;
}

.variance__head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.variance__no {
  font-size: 0.9375rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.variance__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.variance__totals {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 8px;
  margin: 12px 0;
}

.variance__totals > div {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.variance__stat {
  font-size: 0.9375rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.variance__stat--down {
  color: var(--md-error);
}

.variance__label {
  color: var(--md-on-surface-variant);
  font-size: 0.6875rem;
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.variance__note {
  margin: 0 0 8px;
}

.variance__list {
  margin: 0;
  padding: 0;
  list-style: none;
  max-height: 45vh;
  overflow-y: auto;
}

.variance__row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto auto auto;
  align-items: center;
  gap: 10px;
  padding: 10px 2px;
  border-bottom: 1px solid var(--md-outline-variant);
  font-variant-numeric: tabular-nums;
}

.variance__name {
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.875rem;
}

.variance__qty,
.variance__value {
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.variance__diff {
  color: var(--md-tertiary);
  font-size: 0.8125rem;
  font-weight: 600;
}

.variance__diff--down {
  color: var(--md-error);
}

.checklist {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 4px 0;
}

.checklist__row {
  display: flex;
  align-items: center;
  gap: 10px;
  width: 100%;
  padding: 12px;
  border: 0;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
  color: inherit;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.checklist__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.checklist__no {
  font-size: 0.875rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.checklist__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.checklist__stats {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.checklist__count {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.checklist__value {
  font-size: 0.8125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.checklist__value--down {
  color: var(--md-error);
}

.sheet__empty {
  padding: 32px 0;
  text-align: center;
}

.sheet__loading {
  padding: 32px 0;
  text-align: center;
}

.log-list {
  display: flex;
  flex-direction: column;
  padding: 4px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
}

.log {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 8px;
}

.log + .log {
  border-top: 1px solid var(--md-outline-variant);
}

.log__icon {
  flex: 0 0 auto;
  width: 32px;
  height: 32px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  font-size: 16px;
}

.log__icon--in {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.log__icon--out {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.log__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.log__title {
  font-size: 0.875rem;
  font-weight: 500;
}

.log__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.log__value {
  text-align: right;
}

.log__in {
  color: var(--md-tertiary);
  font-weight: 600;
}

.log__out {
  color: var(--md-error);
  font-weight: 600;
}

.log__balance {
  display: block;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.sheet__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 40px 0;
  text-align: center;
  color: var(--md-on-surface-variant);
}

.sheet__empty .md-icon {
  font-size: 36px;
}

.sheet__empty .md-support {
  margin: 0;
}

@media (min-width: 1024px) {
  .inventory__appbar {
    padding: 8px 24px;
  }

  .inventory__main {
    padding-top: 16px;
  }

  .inventory__list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }

  .sheet {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>
