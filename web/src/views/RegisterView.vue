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

function categoryIcon(categoryId: number | null): string {
  const category = categories.value.find((item) => item.id === categoryId);
  const name = category?.name.toLowerCase() ?? '';
  if (name.includes('coffee')) {
    return 'local_cafe';
  }
  if (name.includes('bakery') || name.includes('bread')) {
    return 'bakery_dining';
  }
  if (name.includes('cake')) {
    return 'cake';
  }
  if (name.includes('drink') || name.includes('water') || name.includes('tea')) {
    return 'water_drop';
  }
  return 'shopping_bag';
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

function onAddMember(): void {
  void showDialog({
    title: 'Add member',
    message:
      'Member accounts and loyalty points are not configured for this store yet. Ask the owner to enable the customer programme first.',
    confirmButtonText: 'Got it',
  });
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
    <header class="register__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Open shift menu"
        @click="showMenu = true"
      >
        <span class="md-icon">menu</span>
      </button>
      <div class="register__appbar-title">
        <h1>Register</h1>
        <span>Main store</span>
      </div>
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Add member"
        @click="onAddMember"
      >
        <span class="md-icon">person_add</span>
      </button>
    </header>

    <div v-if="!offline.online" class="register__offline">
      <span class="md-icon md-icon--sm">cloud_off</span>
      <span>
        Offline — cached catalog<span v-if="offline.queuedTotal > 0"
          > · {{ offline.queuedTotal }} order(s) queued</span
        >
      </span>
    </div>

    <div class="register__search">
      <span class="md-icon register__search-icon">search</span>
      <input
        v-model="keyword"
        type="search"
        class="register__search-input"
        placeholder="Search product or scan"
        aria-label="Search products"
      />
      <button
        type="button"
        class="m3-icon-btn register__scan"
        aria-label="Scan barcode"
        @click="showScanner = true"
      >
        <span class="md-icon">qr_code_scanner</span>
      </button>
    </div>

    <div class="register__body">
      <nav class="cats m3-tabs" aria-label="Product categories">
        <button
          type="button"
          class="cat m3-tab"
          :class="{ 'cat--on': activeCategory === null, 'm3-tab--active': activeCategory === null }"
          @click="selectCategory(null)"
        >
          All
        </button>
        <button
          v-for="category in categories"
          :key="category.id"
          type="button"
          class="cat m3-tab"
          :class="{
            'cat--on': activeCategory === category.id,
            'm3-tab--active': activeCategory === category.id,
          }"
          @click="selectCategory(category.id)"
        >
          {{ category.name }}
        </button>
      </nav>

      <div class="gridwrap">
        <div class="grid">
          <button
            v-for="product in visibleProducts"
            :key="product.id"
            type="button"
            class="card"
            :class="{ 'card--off': isSoldOut(product) }"
            :disabled="isSoldOut(product)"
            @click="addProduct(product)"
          >
            <div class="card__img">
              <img
                v-if="product.imageUrl"
                :src="product.imageUrl"
                :alt="product.name"
              />
              <span v-else class="card__icon material-symbols-rounded">
                {{ categoryIcon(product.categoryId) }}
              </span>
              <span v-if="isSoldOut(product)" class="card__badge">Sold out</span>
            </div>
            <div class="card__body">
              <span class="card__name">{{ product.name }}</span>
              <span class="card__meta">
                <span class="card__price">{{ formatMoney(product.priceFen) }}</span>
                <span class="card__add material-symbols-rounded">add</span>
              </span>
            </div>
          </button>
        </div>

        <van-empty
          v-if="!loading && visibleProducts.length === 0"
          description="No products found"
        />
      </div>

      <aside class="cartpanel">
        <div class="cartpanel__head">
          <span>Cart</span>
          <span class="cartpanel__count">{{ cart.count }}</span>
        </div>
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
            <button
              type="button"
              class="cartline__del m3-icon-btn"
              aria-label="Remove item"
              @click="cart.remove(item.productId)"
            >
              <span class="md-icon md-icon--sm">close</span>
            </button>
          </div>
          <div v-if="cart.count === 0" class="cartpanel__empty">
            <span class="md-icon">shopping_cart</span>
            <span>Cart is empty</span>
            <span>Tap a product to add it.</span>
          </div>
        </div>
        <div class="cartpanel__foot">
          <div class="cartpanel__total">
            <span>Total</span>
            <strong>{{ formatMoney(cart.subtotalFen) }}</strong>
          </div>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="cart.count === 0"
            @click="goCheckout"
          >
            Checkout
          </button>
        </div>
      </aside>
    </div>

    <div class="cartbar">
      <button
        type="button"
        class="cartbar__summary"
        :disabled="cart.count === 0"
        @click="goCheckout"
      >
        <span class="cartbar__cart-icon material-symbols-rounded">
          shopping_cart
        </span>
        <span class="cartbar__text">
          <span class="cartbar__count">Cart · {{ cart.count }} item(s)</span>
          <span class="cartbar__total">{{ formatMoney(cart.subtotalFen) }}</span>
        </span>
        <span class="md-icon cartbar__chevron">chevron_right</span>
      </button>
      <button
        type="button"
        class="m3-btn m3-btn--filled cartbar__checkout"
        :disabled="cart.count === 0"
        @click="goCheckout"
      >
        Checkout
      </button>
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
</style>

<style scoped>
/* M3 Expressive register surface. Kept in a second block so the legacy layout
   rules above remain as a fallback for the desktop grid. */
.register {
  padding-bottom: calc(152px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.register__appbar {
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

.register__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.register__appbar-title h1 {
  margin: 0;
  font-size: 22px;
  line-height: 28px;
  font-weight: 500;
  color: var(--md-on-surface);
}

.register__appbar-title span {
  font-size: 12px;
  line-height: 16px;
  color: var(--md-on-surface-variant);
}

.register__offline {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 16px 8px;
  padding: 10px 14px;
  border-radius: var(--md-shape-md);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 13px;
}

.register__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  margin: 4px 16px 8px;
  padding: 0 6px 0 16px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
}

.register__search-icon {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.register__search-input {
  flex: 1;
  min-width: 0;
  height: 100%;
  border: 0;
  outline: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 15px;
}

.register__search-input::placeholder {
  color: var(--md-on-surface-variant);
}

.register__search-input::-webkit-search-cancel-button {
  appearance: none;
}

.register__scan {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  color: var(--md-primary);
}

.cats {
  height: 48px;
  padding: 0 8px;
  margin: 0;
  gap: 0;
  overflow-x: auto;
  border-bottom: 1px solid var(--md-outline-variant);
}

.cats .cat {
  flex: 0 0 auto;
  width: auto;
  padding: 0 16px;
  border: 0;
  border-radius: 0;
  background: transparent;
  color: var(--md-on-surface-variant);
  font-family: inherit;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
}

.cats .cat::after {
  height: 3px;
}

.cats .cat--on {
  background: transparent;
  color: var(--md-primary);
  font-weight: 600;
}

.grid {
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 12px;
  padding: 12px 16px 20px;
}

.card {
  display: flex;
  flex-direction: column;
  padding: 0;
  border: 0;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-low);
  text-align: left;
  font-family: inherit;
  overflow: hidden;
  cursor: pointer;
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
  transition:
    transform var(--md-duration-short) var(--md-ease-spring),
    box-shadow var(--md-duration-short) var(--md-ease-standard);
}

.card:hover {
  transform: translateY(-1px);
  box-shadow: 0 3px 12px rgb(0 0 0 / 10%);
}

.card:active {
  transform: scale(0.975);
}

.card--off {
  opacity: 0.5;
  cursor: not-allowed;
}

.card__img {
  height: 116px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: var(--md-surface-container-high);
}

.card__icon {
  font-size: 44px;
  color: var(--md-on-surface-variant);
  opacity: 0.65;
}

.card__badge {
  position: absolute;
  top: 8px;
  right: 8px;
  padding: 4px 8px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 11px;
  font-weight: 600;
}

.card__body {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 12px 14px;
}

.card__name {
  min-height: 40px;
  color: var(--md-on-surface);
  font-size: 15px;
  line-height: 20px;
  font-weight: 500;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.card__meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}

.card__price {
  margin: 0;
  color: var(--md-primary);
  font-size: 14px;
  font-weight: 600;
}

.card__add {
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 20px;
}

.cartbar {
  left: 0;
  right: 0;
  bottom: calc(80px + var(--cobra-safe-bottom));
  padding: 8px 12px;
  background: var(--md-surface-container-low);
  border-top: 1px solid var(--md-outline-variant);
  box-shadow: 0 -2px 12px rgb(0 0 0 / 8%);
}

.cartbar__summary {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
  height: 52px;
  padding: 0 8px;
  border: 0;
  border-radius: var(--md-shape-md);
  background: transparent;
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.cartbar__summary:disabled {
  cursor: default;
  opacity: 0.6;
}

.cartbar__cart-icon {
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

.cartbar__text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.cartbar__count {
  color: var(--md-on-surface-variant);
  font-size: 12px;
  line-height: 16px;
}

.cartbar__total {
  color: var(--md-on-surface);
  font-size: 16px;
  line-height: 22px;
  font-weight: 600;
}

.cartbar__chevron {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
}

.cartbar__checkout {
  flex: 0 0 auto;
  min-height: 48px;
  padding: 0 20px;
}

.cartpanel {
  border: 0;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.cartpanel__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 18px 20px 12px;
  border-bottom: 1px solid var(--md-outline-variant);
  font-size: 18px;
  font-weight: 600;
}

.cartpanel__count {
  min-width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 12px;
  font-weight: 600;
}

.cartline {
  gap: 6px;
  padding: 12px 2px;
  border-bottom-color: var(--md-outline-variant);
}

.cartline__del {
  width: 32px;
  height: 32px;
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
}

.cartpanel__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 48px 0;
  color: var(--md-on-surface-variant);
}

.cartpanel__empty .md-icon {
  font-size: 40px;
  opacity: 0.5;
}

.cartpanel__total strong {
  color: var(--md-primary);
  font-size: 22px;
}

@media (min-width: 1024px) {
  .register {
    height: 100vh;
    padding-bottom: 0;
    overflow: hidden;
  }

  .register__appbar {
    position: static;
    top: auto;
    padding: 8px 24px;
    background: var(--md-surface);
  }

  .register__search {
    margin: 4px 24px 12px;
    max-width: 560px;
  }

  .register__body {
    flex: 1;
    min-height: 0;
    flex-direction: row;
    gap: 20px;
    padding: 0 24px 24px;
  }

  .cats {
    flex: 0 0 200px;
    height: 100%;
    flex-direction: column;
    gap: 4px;
    padding: 4px;
    overflow: visible;
    border-bottom: 0;
    border-radius: var(--md-shape-lg);
    background: var(--md-surface-container-low);
  }

  .gridwrap {
    flex: 1 1 auto;
    min-width: 0;
    overflow-y: auto;
    padding-right: 4px;
  }

  .cats .cat {
    width: 100%;
    height: 44px;
    display: flex;
    align-items: center;
    padding: 0 16px;
    border-radius: var(--md-shape-full);
    text-align: left;
  }

  .cats .cat::after {
    display: none;
  }

  .cats .cat:hover {
    background: var(--md-surface-container);
  }

  .cats .cat--on {
    background: var(--md-secondary-container);
    color: var(--md-on-secondary-container);
  }

  .grid {
    grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
    padding: 0;
  }

  .card__img {
    height: 132px;
  }

  .cartpanel {
    display: flex;
    flex-direction: column;
    flex: 0 0 360px;
    max-width: 360px;
    overflow: hidden;
  }

  .cartbar {
    display: none;
  }
}
</style>
