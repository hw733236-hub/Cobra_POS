<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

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
const isManager = computed(() => auth.role === 'manager');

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
    isManager.value &&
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
    <van-nav-bar title="Purchases" left-arrow @click-left="goBack">
      <template v-if="isManager" #right>
        <span class="nav-action" @click="openNew()">New</span>
      </template>
    </van-nav-bar>

    <van-tabs v-model:active="statusIndex" shrink>
      <van-tab v-for="tab in STATUS_TABS" :key="tab.label" :title="tab.label" />
    </van-tabs>

    <van-cell-group inset class="purchases__filter">
      <van-cell
        title="Supplier"
        :value="filterLabel"
        is-link
        @click="showFilterSupplier = true"
      />
    </van-cell-group>

    <div class="purchases__export">
      <van-button
        block
        plain
        type="primary"
        icon="down"
        :loading="exporting"
        @click="onExport"
      >
        Download purchases
      </van-button>
    </div>

    <van-cell-group inset class="purchases__list">
      <van-cell
        v-for="order in items"
        :key="order.id"
        is-link
        @click="openDetail(order)"
      >
        <template #title>
          <span class="purchases__no">{{ order.no }}</span>
          <van-tag
            :type="STATUS_META[order.status].tag"
            class="purchases__badge"
          >
            {{ STATUS_META[order.status].label }}
          </van-tag>
        </template>
        <template #label>
          <span>{{ order.supplier?.name || 'Unknown supplier' }}</span>
          <span class="purchases__sep">·</span>
          <span>{{ formatTime(order.createdAt) }}</span>
        </template>
        <template #value>
          <div class="purchases__total">{{ formatMoney(order.totalFen) }}</div>
        </template>
      </van-cell>
    </van-cell-group>

    <van-empty v-if="!loading && items.length === 0" description="No purchase orders" />

    <div v-if="hasMore" class="purchases__more">
      <van-button size="small" :loading="loading" @click="load(false)">
        Load more
      </van-button>
    </div>

    <!-- Supplier filter -->
    <van-popup v-model:show="showFilterSupplier" position="bottom" round>
      <div class="sheet sheet--list">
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
      :style="{ maxHeight: '88%' }"
    >
      <div class="sheet">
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
            <van-button
              block
              round
              type="primary"
              :disabled="detail.items.every((item) => remainingQty(item) === 0)"
              @click="openReceive"
            >
              Receive goods
            </van-button>
            <van-button
              block
              round
              plain
              type="danger"
              class="sheet__actions--spaced"
              @click="onCancel"
            >
              Cancel order
            </van-button>
          </div>
        </template>
      </div>
    </van-popup>

    <!-- New purchase -->
    <van-popup
      v-model:show="showNew"
      position="bottom"
      round
      :style="{ maxHeight: '92%' }"
    >
      <div class="sheet">
        <div class="sheet__title">New purchase order</div>
        <van-cell-group inset>
          <van-field
            :model-value="newSupplierName"
            readonly
            is-link
            label="Supplier"
            placeholder="Select supplier"
            @click="showNewSupplierPicker = true"
          />
        </van-cell-group>

        <div class="draft__header">
          <span>Items</span>
          <span class="draft__add" @click="openProductPicker">+ Add product</span>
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
            <van-icon name="cross" class="draft__remove" @click="removeDraft(index)" />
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
          <van-button
            block
            round
            type="primary"
            :loading="saving"
            @click="submitNew"
          >
            Create purchase order
          </van-button>
        </div>
      </div>
    </van-popup>

    <!-- New purchase supplier picker -->
    <van-popup v-model:show="showNewSupplierPicker" position="bottom" round>
      <div class="sheet sheet--list">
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
      :style="{ maxHeight: '85%' }"
    >
      <div class="sheet sheet--list">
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
      <div class="sheet">
        <div class="sheet__title">Receive goods</div>
        <div class="sheet__hint">
          Quantities default to the remaining amount. Adjust for partial delivery.
        </div>
        <div class="receive__toolbar">
          <van-button size="small" plain type="primary" @click="fillAll">
            Fill all
          </van-button>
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
          <van-button
            block
            round
            type="primary"
            :loading="receiving"
            @click="submitReceive"
          >
            Confirm receipt
          </van-button>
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

.sheet__actions--spaced {
  margin-top: 10px;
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
  font-size: 13px;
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
  font-size: 12px;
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
