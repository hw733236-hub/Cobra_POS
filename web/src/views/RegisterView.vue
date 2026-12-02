<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import type { ActionSheetAction } from 'vant';
import {
  showConfirmDialog,
  showDialog,
  showFailToast,
  showSuccessToast,
  showToast,
} from 'vant';

import type { CategoryDto } from '@/api/categories';
import { getCatalog } from '@/api/catalog';
import { getProductByBarcode, type ProductDto } from '@/api/products';
import { getCurrentShift, startShift } from '@/api/shifts';
import BarcodeScanner from '@/components/BarcodeScanner.vue';
import TabBar from '@/components/TabBar.vue';
import {
  readCatalogSnapshot,
  saveCatalogSnapshot,
} from '@/offline/db';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import { useOfflineStore } from '@/stores/offline';
import { formatMoney } from '@/utils/money';

const auth = useAuthStore();
const cart = useCartStore();
const offline = useOfflineStore();
const router = useRouter();

const categories = ref<CategoryDto[]>([]);
const products = ref<ProductDto[]>([]);
const loading = ref(false);
const keyword = ref('');
const activeCategory = ref<number | null>(null);
const showScanner = ref(false);
const showMenu = ref(false);

const menuActions: ActionSheetAction[] = [
  { name: 'Current shift' },
  { name: 'Sign out' },
];

// 收银台预加载全量在售商品，分类/关键词在当前班次内本地过滤（便于离线）
const visibleProducts = computed(() => {
  const kw = keyword.value.trim().toLowerCase();
  return products.value.filter((product) => {
    if (
      activeCategory.value !== null &&
      product.categoryId !== activeCategory.value
    ) {
      return false;
    }
    if (kw && !product.name.toLowerCase().includes(kw)) {
      return false;
    }
    return true;
  });
});

function isSoldOut(product: ProductDto): boolean {
  return product.stock <= 0;
}

async function loadCatalog(): Promise<void> {
  loading.value = true;
  try {
    const data = await getCatalog();
    categories.value = data.categories;
    products.value = data.products;
    void saveCatalogSnapshot(data);
  } catch (error) {
    // 断网 / 接口不可用时回落到 IndexedDB 快照，收银台仍可浏览与下单
    const snapshot = await readCatalogSnapshot();
    if (snapshot) {
      categories.value = snapshot.data.categories;
      products.value = snapshot.data.products;
      showToast('Offline — showing saved catalog');
    } else {
      showFailToast(
        error instanceof Error ? error.message : 'Failed to load catalog',
      );
    }
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void loadCatalog();
  void ensureShift();
  window.addEventListener('keydown', onKeydown);
});

// 进入收银台即开始当班（幂等），保证订单能归属当前班次
async function ensureShift(): Promise<void> {
  try {
    await startShift();
  } catch {
    // 班次创建失败不阻塞收银
  }
}

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  if (bufferTimer) {
    window.clearTimeout(bufferTimer);
  }
});

function selectCategory(id: number | null): void {
  activeCategory.value = id;
}

function addProduct(product: ProductDto): void {
  if (isSoldOut(product)) {
    showToast('Sold out');
    return;
  }
  cart.add({
    productId: product.id,
    name: product.name,
    priceFen: product.priceFen,
  });
  showToast(`${product.name} added`);
}

async function addByBarcode(rawCode: string): Promise<void> {
  const code = rawCode.trim();
  if (!code) {
    return;
  }
  try {
    const product = await getProductByBarcode(code);
    if (!product.onSale || isSoldOut(product)) {
      showFailToast('Product unavailable');
      return;
    }
    cart.add({
      productId: product.id,
      name: product.name,
      priceFen: product.priceFen,
    });
    showSuccessToast(`${product.name} added`);
  } catch {
    // 离线时按本地快照条码兜底，避免扫码完全失效
    if (!offline.online) {
      const local = products.value.find((product) => product.barcode === code);
      if (local && local.onSale && !isSoldOut(local)) {
        cart.add({
          productId: local.id,
          name: local.name,
          priceFen: local.priceFen,
        });
        showSuccessToast(`${local.name} added`);
        return;
      }
    }
    showFailToast('Product not found');
  }
}

// 扫码枪（HID 键盘）：快速连续输入 + 回车，命中条码自动加购
let buffer = '';
let bufferTimer: number | undefined;

function onKeydown(event: KeyboardEvent): void {
  const target = event.target as HTMLElement | null;
  if (target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName)) {
    return;
  }
  if (event.key === 'Enter') {
    const code = buffer;
    buffer = '';
    if (bufferTimer) {
      window.clearTimeout(bufferTimer);
      bufferTimer = undefined;
    }
    if (code.length >= 4) {
      void addByBarcode(code);
    }
    return;
  }
  if (event.key.length === 1) {
    buffer += event.key;
    if (bufferTimer) {
      window.clearTimeout(bufferTimer);
    }
    bufferTimer = window.setTimeout(() => {
      buffer = '';
    }, 400);
  }
}

function goCheckout(): void {
  if (cart.count === 0) {
    showToast('Please add items first');
    return;
  }
  void router.push('/checkout');
}

function onScanError(message: string): void {
  showFailToast(message || 'Camera unavailable');
}

async function onMenuSelect(action: ActionSheetAction): Promise<void> {
  showMenu.value = false;
  if (action.name === 'Sign out') {
    await signOut();
    return;
  }
  try {
    const shift = await getCurrentShift();
    if (!shift) {
      showDialog({ title: 'Current shift', message: 'No active shift' });
      return;
    }
    const startedAt = new Date(shift.startedAt).toLocaleString();
    showDialog({
      title: 'Current shift',
      message: `Started ${startedAt} · ${shift.orderCount} orders · ${formatMoney(shift.totalFen)}`,
    });
  } catch (error) {
    showFailToast(
      error instanceof Error ? error.message : 'Failed to load shift',
    );
  }
}

async function signOut(): Promise<void> {
  if (offline.queuedTotal > 0) {
    try {
      await showConfirmDialog({
        title: 'Offline orders pending',
        message: `${offline.queuedTotal} order(s) are waiting to upload. Sign out anyway? They will upload next time you sign in to this account.`,
      });
    } catch {
      return;
    }
  }
  try {
    await showConfirmDialog({
      title: 'Sign out',
      message: 'Sign out of Cobra POS?',
    });
  } catch {
    return;
  }
  cart.clear();
  auth.clear();
  await router.replace('/login');
}
</script>

<template>
  <div class="page register page--tabbed">
    <van-nav-bar title="Register">
      <template #left>
        <van-icon name="wap-nav" size="20" @click="showMenu = true" />
      </template>
    </van-nav-bar>

    <div v-if="!offline.online" class="register__offline">
      <van-icon name="warning-o" />
      <span>
        Offline — cached catalog<span v-if="offline.queuedTotal > 0"
          > · {{ offline.queuedTotal }} order(s) queued</span
        >
      </span>
    </div>

    <van-search v-model="keyword" placeholder="Search products" shape="round">
      <template #right-icon>
        <van-icon
          name="scan"
          size="22"
          class="register__scan"
          @click="showScanner = true"
        />
      </template>
    </van-search>

    <div class="register__body">
      <nav class="cats">
        <button
          type="button"
          class="cat"
          :class="{ 'cat--on': activeCategory === null }"
          @click="selectCategory(null)"
        >
          All
        </button>
        <button
          v-for="category in categories"
          :key="category.id"
          type="button"
          class="cat"
          :class="{ 'cat--on': activeCategory === category.id }"
          @click="selectCategory(category.id)"
        >
          {{ category.name }}
        </button>
      </nav>

      <div class="gridwrap">
        <div class="grid">
          <div
            v-for="product in visibleProducts"
            :key="product.id"
            class="card"
            :class="{ 'card--off': isSoldOut(product) }"
            @click="addProduct(product)"
          >
            <div class="card__img">
              <img
                v-if="product.imageUrl"
                :src="product.imageUrl"
                :alt="product.name"
              />
              <span v-else class="card__noimg">No Image</span>
              <van-tag v-if="isSoldOut(product)" type="danger" class="card__badge">
                Sold out
              </van-tag>
            </div>
            <div class="card__body">
              <div class="card__name">{{ product.name }}</div>
              <div class="card__price">{{ formatMoney(product.priceFen) }}</div>
            </div>
          </div>
        </div>

        <van-empty
          v-if="!loading && visibleProducts.length === 0"
          description="No products found"
        />
      </div>

      <aside class="cartpanel">
        <div class="cartpanel__head">Cart · {{ cart.count }} item(s)</div>
        <div class="cartpanel__body">
          <div
            v-for="item in cart.items"
            :key="item.productId"
            class="cartline"
          >
            <div class="cartline__info">
              <div class="cartline__name">{{ item.name }}</div>
              <div class="cartline__price">{{ formatMoney(item.priceFen) }}</div>
            </div>
            <van-stepper v-model="item.qty" :min="1" integer theme="round" />
            <van-icon
              name="cross"
              class="cartline__del"
              @click="cart.remove(item.productId)"
            />
          </div>
          <div v-if="cart.count === 0" class="cartpanel__empty">
            Cart is empty
          </div>
        </div>
        <div class="cartpanel__foot">
          <div class="cartpanel__total">
            <span>Total</span>
            <strong>{{ formatMoney(cart.subtotalFen) }}</strong>
          </div>
          <van-button
            type="primary"
            block
            round
            :disabled="cart.count === 0"
            @click="goCheckout"
          >
            Checkout
          </van-button>
        </div>
      </aside>
    </div>

    <div class="cartbar">
      <div class="cartbar__info">
        <div class="cartbar__count">{{ cart.count }} item(s)</div>
        <div class="cartbar__total">{{ formatMoney(cart.subtotalFen) }}</div>
      </div>
      <van-button
        type="primary"
        round
        :disabled="cart.count === 0"
        @click="goCheckout"
      >
        Checkout
      </van-button>
    </div>

    <van-action-sheet
      v-model:show="showMenu"
      :actions="menuActions"
      cancel-text="Cancel"
      @select="onMenuSelect"
    />

    <BarcodeScanner
      v-model:show="showScanner"
      @detected="addByBarcode"
      @error="onScanError"
    />

    <TabBar />
  </div>
</template>

<style scoped>
.register {
  padding-bottom: calc(112px + var(--cobra-safe-bottom));
}

.register__scan {
  color: var(--cobra-primary);
}

.register__offline {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 8px 16px;
  background: #fff7ed;
  border-bottom: 1px solid #fed7aa;
  color: #b45309;
  font-size: 13px;
}

.register__body {
  display: flex;
  flex-direction: column;
}

/* Categories: horizontal chips on mobile. */
.cats {
  display: flex;
  gap: 8px;
  padding: 4px 16px 12px;
  overflow-x: auto;
}

.cat {
  flex: 0 0 auto;
  padding: 6px 14px;
  border: 1px solid var(--cobra-border);
  border-radius: 999px;
  background: var(--cobra-surface);
  color: var(--cobra-text);
  font-size: 14px;
  white-space: nowrap;
  cursor: pointer;
}

.cat--on {
  border-color: var(--cobra-primary);
  background: var(--cobra-primary);
  color: var(--cobra-on-primary);
}

.gridwrap {
  min-width: 0;
}

.grid {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: 12px;
  padding: 0 16px 16px;
}

.card {
  background: var(--cobra-surface);
  border: 1px solid var(--cobra-border);
  border-radius: var(--cobra-radius);
  overflow: hidden;
  cursor: pointer;
}

.card--off {
  opacity: 0.5;
}

.card__img {
  position: relative;
  width: 100%;
  height: 120px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f2f3f5;
}

.card__img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.card__noimg {
  color: var(--cobra-text-muted);
  font-size: 12px;
}

.card__badge {
  position: absolute;
  top: 6px;
  right: 6px;
}

.card__body {
  padding: 8px 10px 10px;
}

.card__name {
  font-weight: 600;
  color: var(--cobra-text);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card__price {
  margin-top: 6px;
  font-weight: 600;
  color: var(--cobra-primary);
}

/* Desktop-only persistent cart: hidden on mobile. */
.cartpanel {
  display: none;
}

.cartpanel__head {
  padding: 12px 16px;
  border-bottom: 1px solid var(--cobra-border);
  font-weight: 600;
}

.cartpanel__body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 6px 14px;
}

.cartpanel__empty {
  padding: 32px 0;
  text-align: center;
  color: var(--cobra-text-muted);
  font-size: 13px;
}

.cartline {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 2px;
  border-bottom: 1px solid var(--cobra-border);
}

.cartline__info {
  flex: 1;
  min-width: 0;
}

.cartline__name {
  font-weight: 600;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.cartline__price {
  font-size: 12px;
  color: var(--cobra-text-muted);
}

.cartline__del {
  color: var(--cobra-text-muted);
  cursor: pointer;
}

.cartpanel__foot {
  padding: 12px 16px;
  border-top: 1px solid var(--cobra-border);
}

.cartpanel__total {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
  font-weight: 600;
}

.cartpanel__total strong {
  font-size: 18px;
  color: var(--cobra-primary);
}

/* Mobile bottom cart bar. */
.cartbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: calc(50px + var(--cobra-safe-bottom));
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 8px 16px;
  background: var(--cobra-surface);
  border-top: 1px solid var(--cobra-border);
  box-shadow: 0 -2px 8px rgba(15, 23, 42, 0.06);
}

.cartbar__count {
  font-size: 12px;
  color: var(--cobra-text-muted);
}

.cartbar__total {
  font-size: 16px;
  font-weight: 600;
  color: var(--cobra-text);
}

/* Desktop: three-column layout (categories | products | cart). */
@media (min-width: 1024px) {
  .register {
    height: 100vh;
    overflow: hidden;
    padding-bottom: 0;
  }

  .register__body {
    flex: 1;
    min-height: 0;
    flex-direction: row;
    gap: 16px;
    padding: 12px 16px 16px;
  }

  .cats {
    flex: 0 0 200px;
    flex-direction: column;
    gap: 6px;
    padding: 0;
    overflow-x: hidden;
    overflow-y: auto;
  }

  .cat {
    width: 100%;
    text-align: left;
    border-radius: 8px;
  }

  .gridwrap {
    flex: 1 1 auto;
    min-width: 0;
    overflow-y: auto;
    padding-right: 4px;
  }

  .grid {
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    padding: 0;
  }

  .cartpanel {
    display: flex;
    flex-direction: column;
    flex: 0 0 340px;
    max-width: 340px;
    overflow: hidden;
    background: var(--cobra-surface);
    border: 1px solid var(--cobra-border);
    border-radius: var(--cobra-radius);
  }

  .cartbar {
    display: none;
  }
}
</style>
