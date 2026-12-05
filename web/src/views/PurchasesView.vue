<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import { getProduct, listProducts, type ProductDto } from '@/api/products';
import {
  cancelPurchase,
  createPurchase,
  exportPurchases,
  getPurchase,
  listPurchases,
  receivePurchase,
  type PurchaseOrderDto,
  type PurchaseStatus,
} from '@/api/purchases';
import { listSuppliers, type SupplierDto } from '@/api/suppliers';
import { useAuthStore } from '@/stores/auth';
import { formatMoney } from '@/utils/money';

const PAGE_SIZE = 50;

const STATUS_TABS: Array<{ label: string; value?: PurchaseStatus }> = [
  { label: 'All' },
  { label: 'Pending', value: 'pending' },
  { label: 'Partial', value: 'partial' },
  { label: 'Done', value: 'done' },
  { label: 'Canceled', value: 'canceled' },
];

const STATUS_META: Record<
  PurchaseStatus,
  { label: string; tag: 'warning' | 'primary' | 'success' | 'default' }
> = {
  pending: { label: 'Pending', tag: 'warning' },
  partial: { label: 'Partial', tag: 'primary' },
  done: { label: 'Done', tag: 'success' },
  canceled: { label: 'Canceled', tag: 'default' },
};

interface DraftItem {
  productId: number;
  name: string;
  qty: string;
  priceFen: string;
}

interface ReceiveRow {
  productId: number;
  name: string;
  remaining: number;
  qty: string;
}

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();
const canManagePurchases = computed(() => auth.can('purchases'));

const statusIndex = ref(0);
const items = ref<PurchaseOrderDto[]>([]);
const total = ref(0);
const page = ref(1);
const loading = ref(false);

const suppliers = ref<SupplierDto[]>([]);
const filterSupplierId = ref<number | undefined>(undefined);
const showFilterSupplier = ref(false);

const filterLabel = computed(() => {
  if (!filterSupplierId.value) {
    return 'All suppliers';
  }
  const found = suppliers.value.find((s) => s.id === filterSupplierId.value);
  return found?.name ?? 'All suppliers';
});

const activeSuppliers = computed(() =>
  suppliers.value.filter((supplier) => supplier.status),
);

const hasMore = computed(() => items.value.length < total.value);

async function loadSuppliers(): Promise<void> {
  try {
    const res = await listSuppliers({ page: 1, pageSize: 100 });
    suppliers.value = res.items;
  } catch {
    suppliers.value = [];
  }
}

async function load(reset = true): Promise<void> {
  if (loading.value) {
    return;
  }
  loading.value = true;
  if (reset) {
    page.value = 1;
  }
  try {
    const res = await listPurchases({
      page: page.value,
      pageSize: PAGE_SIZE,
      status: STATUS_TABS[statusIndex.value]?.value,
      supplierId: filterSupplierId.value,
    });
    items.value = reset ? res.items : [...items.value, ...res.items];
    total.value = res.total;
    page.value += 1;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

watch(statusIndex, () => {
  void load();
});

onMounted(async () => {
  void loadSuppliers();
  await load();

  const rawProductId = Number(route.query.productId);
  if (Number.isInteger(rawProductId) && rawProductId > 0) {
    const rawQty = Number(route.query.qty);
    const qty = Number.isInteger(rawQty) && rawQty > 0 ? rawQty : 1;
    try {
      const product = await getProduct(rawProductId);
      openNew([
        {
          productId: product.id,
          name: product.name,
          qty: String(qty),
          priceFen: String(product.costFen || product.priceFen),
        },
      ]);
    } catch {
      showFailToast('Product not found');
    }
    void router.replace({ path: '/purchases' });
  }
});

function selectFilterSupplier(id?: number): void {
  filterSupplierId.value = id;
  showFilterSupplier.value = false;
  void load();
}

// ------- Detail -------
const showDetail = ref(false);
const detail = ref<PurchaseOrderDto | null>(null);
const detailLoading = ref(false);

const canOperate = computed(
  () =>
    canManagePurchases.value &&
    detail.value !== null &&
    (detail.value.status === 'pending' || detail.value.status === 'partial'),
);

async function openDetail(order: PurchaseOrderDto): Promise<void> {
  detail.value = order;
  showDetail.value = true;
  detailLoading.value = true;
  try {
    detail.value = await getPurchase(order.id);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    detailLoading.value = false;
  }
}

function remainingQty(item: { qty: number; receivedQty: number }): number {
  return Math.max(item.qty - item.receivedQty, 0);
}

// ------- New purchase -------
const showNew = ref(false);
const newSupplierId = ref<number | undefined>(undefined);
const draftItems = ref<DraftItem[]>([]);
const saving = ref(false);
const showNewSupplierPicker = ref(false);
const showProductPicker = ref(false);
const productKeyword = ref('');
/** True while a picker was opened from the draft sheet and the draft should come back. */
const returnToDraft = ref(false);

function openSupplierPicker(): void {
  returnToDraft.value = true;
  showNew.value = false;
  showNewSupplierPicker.value = true;
}

function onChildSheetClosed(): void {
  if (!returnToDraft.value) {
    return;
  }
  returnToDraft.value = false;
  showNew.value = true;
}
const products = ref<ProductDto[]>([]);
const productLoading = ref(false);

const newSupplierName = computed(() => {
  if (!newSupplierId.value) {
    return '';
  }
  return suppliers.value.find((s) => s.id === newSupplierId.value)?.name ?? '';
});

const draftTotal = computed(() =>
  draftItems.value.reduce((sum, item) => sum + lineAmount(item), 0),
);

function lineAmount(item: DraftItem): number {
  const qty = Number(item.qty);
  const price = Number(item.priceFen);
  if (!Number.isFinite(qty) || !Number.isFinite(price)) {
    return 0;
  }
  return Math.max(Math.floor(qty), 0) * Math.max(Math.floor(price), 0);
}

function openNew(prefill: DraftItem[] = []): void {
  newSupplierId.value = undefined;
  draftItems.value = prefill;
  productKeyword.value = '';
  products.value = [];
  showNew.value = true;
}

function selectNewSupplier(id: number): void {
  newSupplierId.value = id;
  showNewSupplierPicker.value = false;
}

async function openProductPicker(): Promise<void> {
  returnToDraft.value = true;
  showNew.value = false;
  showProductPicker.value = true;
  productKeyword.value = '';
  await searchProducts();
}

async function searchProducts(): Promise<void> {
  productLoading.value = true;
  try {
    const res = await listProducts({
      keyword: productKeyword.value.trim() || undefined,
      onSale: true,
      page: 1,
      pageSize: 50,
    });
    products.value = res.items;
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    productLoading.value = false;
  }
}

let productTimer: ReturnType<typeof setTimeout> | undefined;
watch(productKeyword, () => {
  if (productTimer) {
    clearTimeout(productTimer);
  }
  productTimer = setTimeout(() => {
    void searchProducts();
  }, 350);
});

function addProduct(product: ProductDto): void {
  const existing = draftItems.value.find((item) => item.productId === product.id);
  if (existing) {
    existing.qty = String(Number(existing.qty || 0) + 1);
  } else {
    draftItems.value.push({
      productId: product.id,
      name: product.name,
      qty: '1',
      priceFen: String(product.costFen || product.priceFen),
    });
  }
  showProductPicker.value = false;
}

function removeDraft(index: number): void {
  draftItems.value.splice(index, 1);
}

async function submitNew(): Promise<void> {
  if (!newSupplierId.value) {
    showFailToast('Select a supplier');
    return;
  }
  if (draftItems.value.length === 0) {
    showFailToast('Add at least one product');
    return;
  }
  const payloadItems: Array<{ productId: number; qty: number; priceFen: number }> = [];
  for (const item of draftItems.value) {
    const qty = Number(item.qty);
    const priceFen = Number(item.priceFen);
    if (!Number.isInteger(qty) || qty <= 0) {
      showFailToast(`Enter a valid quantity for ${item.name}`);
      return;
    }
    if (!Number.isInteger(priceFen) || priceFen < 0) {
      showFailToast(`Enter a valid unit cost for ${item.name}`);
      return;
    }
    payloadItems.push({ productId: item.productId, qty, priceFen });
  }
  saving.value = true;
  try {
    const created = await createPurchase({
      supplierId: newSupplierId.value,
      items: payloadItems,
    });
    showSuccessToast('Purchase order created');
    showNew.value = false;
    await load();
    await openDetail(created);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Create failed');
  } finally {
    saving.value = false;
  }
}

// ------- Receive -------
const showReceive = ref(false);
const receiveRows = ref<ReceiveRow[]>([]);
const receiving = ref(false);

function openReceive(): void {
  const order = detail.value;
  if (!order) {
    return;
  }
  receiveRows.value = order.items
    .filter((item) => remainingQty(item) > 0)
    .map((item) => ({
      productId: item.productId,
      name: item.product?.name ?? `#${item.productId}`,
      remaining: remainingQty(item),
      qty: String(remainingQty(item)),
    }));
  showReceive.value = true;
}

function fillAll(): void {
  receiveRows.value.forEach((row) => {
    row.qty = String(row.remaining);
  });
}

async function submitReceive(): Promise<void> {
  const order = detail.value;
  if (!order) {
    return;
  }
  const payloadItems: Array<{ productId: number; qty: number }> = [];
  for (const row of receiveRows.value) {
    const qty = Number(row.qty);
    if (!Number.isInteger(qty) || qty < 0) {
      showFailToast(`Enter a valid quantity for ${row.name}`);
      return;
    }
    if (qty > row.remaining) {
      showFailToast(`Quantity exceeds remaining for ${row.name}`);
      return;
    }
    if (qty > 0) {
      payloadItems.push({ productId: row.productId, qty });
    }
  }
  if (payloadItems.length === 0) {
    showFailToast('Enter at least one received quantity');
    return;
  }
  receiving.value = true;
  try {
    const updated = await receivePurchase(order.id, payloadItems);
    detail.value = updated;
    showReceive.value = false;
    showSuccessToast('Goods received');
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Receive failed');
  } finally {
    receiving.value = false;
  }
}

async function onCancel(): Promise<void> {
  const order = detail.value;
  if (!order) {
    return;
  }
  try {
    await showConfirmDialog({
      title: 'Cancel purchase order',
      message: `Cancel ${order.no}? Received goods will not be reversed.`,
      confirmButtonText: 'Cancel order',
      cancelButtonText: 'Keep',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  try {
    detail.value = await cancelPurchase(order.id);
    showSuccessToast('Purchase order canceled');
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Cancel failed');
  }
}

// ------- Export -------
const showCalendar = ref(false);
const exporting = ref(false);

function onExport(): void {
  showCalendar.value = true;
}

function onCalendarConfirm(value: Date | Date[]): void {
  showCalendar.value = false;
  const dates = Array.isArray(value) ? value : [value, value];
  const [start, end] = dates;
  const from = new Date(start.getFullYear(), start.getMonth(), start.getDate()).toISOString();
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
    const { blob, filename } = await exportPurchases(from, to);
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
  <div class="page purchases page--narrow">
    <header class="purchases__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="purchases__appbar-title">
        <h1>Purchases</h1>
        <span>{{ total }} order(s)</span>
      </div>
      <button
        v-if="canManagePurchases"
        type="button"
        class="m3-icon-btn"
        aria-label="New purchase order"
        @click="openNew()"
      >
        <span class="md-icon">add</span>
      </button>
    </header>

    <main class="purchases__main">
      <div class="m3-tabs purchases__tabs">
        <button
          v-for="(tab, index) in STATUS_TABS"
          :key="tab.label"
          type="button"
          class="m3-tab"
          :class="{ 'm3-tab--active': statusIndex === index }"
          @click="statusIndex = index"
        >
          {{ tab.label }}
        </button>
      </div>

      <div class="purchases__toolbar">
        <button
          type="button"
          class="purchases__supplier-chip m3-chip"
          :class="{ 'm3-chip--selected': filterSupplierId }"
          @click="showFilterSupplier = true"
        >
          <span class="md-icon md-icon--sm">local_shipping</span>
          {{ filterLabel }}
          <span class="md-icon md-icon--sm">arrow_drop_down</span>
        </button>
        <button
          type="button"
          class="m3-icon-btn purchases__export"
          aria-label="Export purchases"
          :disabled="exporting"
          @click="onExport"
        >
          <span class="md-icon">download</span>
        </button>
      </div>

      <div v-if="items.length" class="purchases__list">
        <button
          v-for="order in items"
          :key="order.id"
          type="button"
          class="purchase"
          @click="openDetail(order)"
        >
          <span class="purchase__icon md-icon">receipt_long</span>
          <span class="purchase__body">
            <span class="purchase__no-row">
              <span class="purchase__no">{{ order.no }}</span>
              <span
                class="purchase__status"
                :class="`purchase__status--${order.status}`"
              >
                {{ STATUS_META[order.status].label }}
              </span>
            </span>
            <span class="purchase__supplier">
              {{ order.supplier?.name || 'Unknown supplier' }}
            </span>
            <span class="purchase__time">{{ formatTime(order.createdAt) }}</span>
          </span>
          <span class="purchase__total">{{ formatMoney(order.totalFen) }}</span>
          <span class="md-icon purchase__chevron">chevron_right</span>
        </button>
      </div>

      <div v-if="!loading && items.length === 0" class="purchases__empty">
        <span class="md-icon purchases__empty-icon">shopping_cart</span>
        <h2>No purchase orders</h2>
        <p class="md-support">Create an order to restock inventory.</p>
      </div>

      <div v-if="hasMore" class="purchases__more">
        <button
          type="button"
          class="m3-btn m3-btn--outlined m3-btn--small"
          :disabled="loading"
          @click="load(false)"
        >
          {{ loading ? 'Loading…' : 'Load more' }}
        </button>
      </div>
    </main>

    <!-- Supplier filter -->
    <van-popup v-model:show="showFilterSupplier" position="bottom" round>
      <div class="sheet sheet--list" v-sheet-drag="() => (showFilterSupplier = false)">
        <div class="sheet__title">Filter by supplier</div>
        <van-cell
          title="All suppliers"
          is-link
          @click="selectFilterSupplier(undefined)"
        />
        <van-cell
          v-for="supplier in suppliers"
          :key="supplier.id"
          :title="supplier.name"
          :label="supplier.status ? '' : 'Inactive'"
          is-link
          @click="selectFilterSupplier(supplier.id)"
        />
      </div>
    </van-popup>

    <!-- Detail -->
    <van-popup
      v-model:show="showDetail"
      position="bottom"
      round
      :style="{ maxHeight: '88%' }">
      <div class="sheet" v-sheet-drag="() => (showDetail = false)">
        <div class="sheet__title">
          {{ detail?.no }}
          <van-tag
            v-if="detail"
            :type="STATUS_META[detail.status].tag"
            class="purchases__badge"
          >
            {{ STATUS_META[detail.status].label }}
          </van-tag>
        </div>
        <van-loading v-if="detailLoading" class="sheet__loading" />
        <template v-else-if="detail">
          <van-cell-group inset>
            <van-cell title="Supplier" :value="detail.supplier?.name || '-'" />
            <van-cell title="Created by" :value="detail.operator?.name || '-'" />
            <van-cell title="Total" :value="formatMoney(detail.totalFen)" />
            <van-cell title="Created at" :value="formatTime(detail.createdAt)" />
          </van-cell-group>

          <van-cell-group inset class="detail__items">
            <van-cell
              v-for="item in detail.items"
              :key="item.id"
              :title="item.product?.name || `#${item.productId}`"
              :label="`Ordered ${item.qty} · Received ${item.receivedQty} · Remaining ${remainingQty(item)}`"
              :value="formatMoney(item.qty * item.priceFen)"
            />
          </van-cell-group>

          <div v-if="canOperate" class="sheet__actions">
            <button
              type="button"
              class="m3-btn m3-btn--filled m3-btn--block"
              :disabled="detail.items.every((item) => remainingQty(item) === 0)"
              @click="openReceive"
            >
              Receive goods
            </button>
            <button
              type="button"
              class="m3-btn m3-btn--outlined-danger m3-btn--block"
              @click="onCancel"
            >
              Cancel order
            </button>
          </div>
        </template>
      </div>
    </van-popup>

    <!-- New purchase -->
    <van-popup
      v-model:show="showNew"
      position="bottom"
      round
      :style="{ maxHeight: '92%' }">
      <div class="sheet" v-sheet-drag="() => (showNew = false)">
        <div class="sheet__title">New purchase order</div>
        <van-cell-group inset>
          <van-field
            :model-value="newSupplierName"
            readonly
            is-link
            label="Supplier"
            placeholder="Select supplier"
            @click="openSupplierPicker"
          />
        </van-cell-group>

        <div class="draft__header">
          <span>Items</span>
          <button
            type="button"
            class="m3-btn m3-btn--text m3-btn--small draft__add"
            @click="openProductPicker"
          >
            <span class="md-icon md-icon--sm">add</span>
            Add product
          </button>
        </div>

        <div v-if="draftItems.length === 0" class="draft__empty">
          No products yet. Tap “Add product”.
        </div>

        <div
          v-for="(item, index) in draftItems"
          :key="item.productId"
          class="draft"
        >
          <div class="draft__head">
            <span class="draft__name">{{ item.name }}</span>
            <button
              type="button"
              class="m3-icon-btn draft__remove"
              :aria-label="`Remove ${item.name}`"
              @click="removeDraft(index)"
            >
              <span class="md-icon">close</span>
            </button>
          </div>
          <div class="draft__fields">
            <van-field
              v-model="item.qty"
              type="digit"
              label="Qty"
              placeholder="0"
            />
            <van-field
              v-model="item.priceFen"
              type="digit"
              label="Unit cost"
              placeholder="0"
            />
          </div>
          <div class="draft__amount">{{ formatMoney(lineAmount(item)) }}</div>
        </div>

        <div class="draft__total">
          <span>Total</span>
          <span class="draft__total-value">{{ formatMoney(draftTotal) }}</span>
        </div>

        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="submitNew"
          >
            {{ saving ? 'Creating…' : 'Create purchase order' }}
          </button>
        </div>
      </div>
    </van-popup>

    <!-- New purchase supplier picker -->
    <van-popup v-model:show="showNewSupplierPicker" position="bottom" round @closed="onChildSheetClosed">
      <div class="sheet sheet--list" v-sheet-drag="() => (showNewSupplierPicker = false)">
        <div class="sheet__title">Select supplier</div>
        <van-empty v-if="activeSuppliers.length === 0" description="No active suppliers" />
        <van-cell
          v-for="supplier in activeSuppliers"
          :key="supplier.id"
          :title="supplier.name"
          :label="[supplier.contact, supplier.phone].filter(Boolean).join(' · ')"
          is-link
          @click="selectNewSupplier(supplier.id)"
        />
      </div>
    </van-popup>

    <!-- Product picker -->
    <van-popup
      v-model:show="showProductPicker"
      position="bottom"
      round
      :style="{ maxHeight: '85%' }" @closed="onChildSheetClosed">
      <div class="sheet sheet--list" v-sheet-drag="() => (showProductPicker = false)">
        <div class="sheet__title">Add product</div>
        <van-search
          v-model="productKeyword"
          placeholder="Search products"
          shape="round"
        />
        <van-loading v-if="productLoading" class="sheet__loading" />
        <template v-else>
          <van-cell
            v-for="product in products"
            :key="product.id"
            :title="product.name"
            :label="`Cost ${formatMoney(product.costFen)} · Stock ${product.stock}`"
            is-link
            @click="addProduct(product)"
          />
          <van-empty v-if="products.length === 0" description="No products" />
        </template>
      </div>
    </van-popup>

    <!-- Receive -->
    <van-popup v-model:show="showReceive" position="bottom" round>
      <div class="sheet" v-sheet-drag="() => (showReceive = false)">
        <div class="sheet__title">Receive goods</div>
        <div class="sheet__hint">
          Quantities default to the remaining amount. Adjust for partial delivery.
        </div>
        <div class="receive__toolbar">
          <button
            type="button"
            class="m3-btn m3-btn--text m3-btn--small"
            @click="fillAll"
          >
            Fill all
          </button>
        </div>
        <van-cell-group inset>
          <van-field
            v-for="row in receiveRows"
            :key="row.productId"
            v-model="row.qty"
            type="digit"
            :label="row.name"
            :placeholder="`Max ${row.remaining}`"
          />
        </van-cell-group>
        <div class="sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="receiving"
            @click="submitReceive"
          >
            {{ receiving ? 'Receiving…' : 'Confirm receipt' }}
          </button>
        </div>
      </div>
    </van-popup>

    <van-calendar
      v-model:show="showCalendar"
      type="range"
      :min-date="new Date(2020, 0, 1)"
      :max-date="new Date(2035, 11, 31)"
      @confirm="onCalendarConfirm"
    />
  </div>
</template>

<style scoped>
.purchases {
  padding-bottom: 24px;
}

.purchases__filter {
  margin-top: 12px;
}

.purchases__export {
  padding: 12px 16px 0;
}

.purchases__list {
  margin-top: 12px;
}

.purchases__no {
  font-weight: 600;
}

.purchases__badge {
  margin-left: 8px;
}

.purchases__sep {
  margin: 0 4px;
}

.purchases__total {
  font-weight: 600;
}

.purchases__more {
  padding: 12px;
  text-align: center;
}

.sheet {
  padding: 16px 0 24px;
}

.sheet--list {
  max-height: 70vh;
  overflow-y: auto;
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
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 16px 16px 0;
}

.detail__items {
  margin-top: 12px;
}

.draft__header {
  display: flex;
  justify-content: space-between;
  padding: 16px 16px 8px;
  font-weight: 600;
}

.draft__add {
  color: var(--cobra-primary);
}

.draft__empty {
  padding: 12px 16px;
  font-size: 0.8125rem;
  color: var(--cobra-text-muted);
}

.draft {
  margin: 0 16px 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--cobra-border, #ebedf0);
}

.draft__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
}

.draft__name {
  font-weight: 600;
}

.draft__remove {
  color: var(--cobra-text-muted);
}

.draft__fields {
  margin-top: 6px;
  overflow: hidden;
  border-radius: 8px;
}

.draft__amount {
  margin-top: 4px;
  font-size: 0.75rem;
  color: var(--cobra-text-muted);
  text-align: right;
}

.draft__total {
  display: flex;
  justify-content: space-between;
  padding: 12px 16px;
  font-weight: 600;
}

.draft__total-value {
  color: var(--cobra-primary);
}

.receive__toolbar {
  padding: 0 16px 8px;
  text-align: right;
}
</style>

<style scoped>
.purchases {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.purchases__appbar {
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

.purchases__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.purchases__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.purchases__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.purchases__main {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 4px 16px 24px;
}

.purchases__tabs {
  margin: 4px -16px 0;
  padding: 0 16px;
  background: var(--md-surface);
}

.purchases__tabs .m3-tab {
  min-width: 0;
  padding: 0 12px;
}

.purchases__toolbar {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 10px 0 12px;
}

.purchases__supplier-chip {
  flex: 1;
  min-width: 0;
  height: 38px;
  justify-content: flex-start;
  cursor: pointer;
}

.purchases__supplier-chip > span:nth-child(2) {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  text-align: left;
}

.purchases__export {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  color: var(--md-on-surface-variant);
}

.purchases__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.purchase {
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

.purchase:hover {
  background: var(--md-surface-container);
}

.purchase__icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 22px;
}

.purchase__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.purchase__no-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.purchase__no {
  font-size: 0.9375rem;
  font-weight: 600;
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
}

.purchase__status {
  padding: 1px 7px;
  border-radius: var(--md-shape-full);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.purchase__status--pending {
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
}

.purchase__status--partial {
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.purchase__status--done {
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
}

.purchase__status--canceled {
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
}

.purchase__supplier {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.purchase__time {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.purchase__total {
  flex: 0 0 auto;
  font-size: 0.9375rem;
  font-weight: 600;
}

.purchase__chevron {
  flex: 0 0 auto;
  color: var(--md-outline);
  font-size: 1.125rem;
}

.purchases__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.purchases__empty-icon {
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

.purchases__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.purchases__empty .md-support {
  margin: 0;
}

.purchases__more {
  padding: 16px 0 0;
  text-align: center;
}

@media (min-width: 1024px) {
  .purchases__appbar {
    padding: 8px 24px;
  }

  .purchases__main {
    padding-top: 8px;
  }

  .purchases__list {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
