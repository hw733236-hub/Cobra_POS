<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showToast } from 'vant';
import { showDialog, showConfirmDialog, showFailToast } from '@/utils/feedback';

import type { CategoryDto } from '@/api/categories';
import { getCatalog } from '@/api/catalog';
import { getProductByBarcode, type ProductDto } from '@/api/products';
import { startShift } from '@/api/shifts';
import BarcodeScanner from '@/components/BarcodeScanner.vue';
import {
  readCatalogSnapshot,
  saveCatalogSnapshot,
} from '@/offline/db';
import { useAuthStore } from '@/stores/auth';
import { useCartStore } from '@/stores/cart';
import { useOfflineStore } from '@/stores/offline';
import { heldTimeLabel } from '@/utils/held';
import { formatMoney } from '@/utils/money';
import {
  isProductSoldOut,
  matchesProductKeyword,
  productCategoryName,
  productStockLabel,
} from '@/utils/product';

const cart = useCartStore();
const auth = useAuthStore();
const offline = useOfflineStore();
const router = useRouter();

const categories = ref<CategoryDto[]>([]);
const products = ref<ProductDto[]>([]);
const loading = ref(false);
const keyword = ref('');
const activeCategory = ref<number | null>(null);
const showScanner = ref(false);
const showHeld = ref(false);
const showProductInfo = ref(false);
const selectedProduct = ref<ProductDto | null>(null);

// 收银台预加载全量在售商品，分类/关键词在当前班次内本地过滤（便于离线）
const visibleProducts = computed(() => {
  const kw = keyword.value.trim();
  const code = Number(kw.replace(/^#/, ''));
  const exactProduct =
    kw && Number.isInteger(code) && code > 0
      ? products.value.find((product) => product.id === code)
      : undefined;
  const source = exactProduct ? [exactProduct] : products.value;
  return source.filter((product) => {
    if (
      activeCategory.value !== null &&
      product.categoryId !== activeCategory.value
    ) {
      return false;
    }
    return matchesProductKeyword(product, kw);
  });
});

function isSoldOut(product: ProductDto): boolean {
  return isProductSoldOut(product);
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

function categoryName(product: ProductDto): string {
  return productCategoryName(product, categories.value);
}

function openProductInfo(product: ProductDto): void {
  selectedProduct.value = product;
  showProductInfo.value = true;
}

function addFromProductInfo(): void {
  if (!selectedProduct.value) {
    return;
  }
  if (isSoldOut(selectedProduct.value)) {
    showToast('Sold out');
    return;
  }
  addProduct(selectedProduct.value);
  showProductInfo.value = false;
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
      showToast('Product unavailable');
      return;
    }
    cart.add({
      productId: product.id,
      name: product.name,
      priceFen: product.priceFen,
    });
    showToast(`${product.name} added`);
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
        showToast(`${local.name} added`);
        return;
      }
    }
    showToast('Product not found');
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

/** 挂单：把当前购物车暂存，收银台可以立刻服务下一位顾客 */
function onHoldSale(): void {
  const held = cart.holdSale();
  if (!held) {
    showToast('Cart is empty');
    return;
  }
  showToast(`Sale held · ${held.count} item(s)`);
}

function openHeld(): void {
  showHeld.value = true;
}

function onResumeHeld(id: string): void {
  const held = cart.resumeHeld(id);
  if (!held) {
    return;
  }
  showHeld.value = false;
  showToast(`Resumed · ${held.count} item(s)`);
}

async function onDiscardHeld(id: string): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Delete held sale?',
      message: 'The held items will be removed from this terminal.',
      confirmButtonText: 'Delete',
      danger: true,
    });
  } catch {
    return;
  }
  cart.discardHeld(id);
}

function onScanError(message: string): void {
  void showDialog({
    title: 'Camera unavailable',
    message: message || 'Camera unavailable. Please try again.',
    confirmButtonText: 'OK',
  });
}
</script>

<template>
  <div class="page register page--tabbed">
    <header class="register__appbar">
      <div class="register__appbar-brand">
        <img
          class="register__logo"
          src="/brand/cobra-logo.png"
          alt=""
          width="32"
          height="32"
          decoding="async"
        />
        <h1>Cobra POS</h1>
      </div>
      <div class="register__appbar-meta">
        <span class="register__cashier-name">{{
          auth.displayName || 'Cashier'
        }}</span>
        <span v-if="auth.profile?.account" class="register__cashier-account">{{
          auth.profile.account
        }}</span>
      </div>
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
        placeholder="Search name, barcode or #"
        aria-label="Search products by name, barcode or product number"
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

    <button
      v-if="cart.heldCount > 0"
      type="button"
      class="register__held-bar"
      @click="openHeld"
    >
      <span class="md-icon md-icon--sm">pause_circle</span>
      <span class="register__held-text">
        {{ cart.heldCount }} held sale<template v-if="cart.heldCount > 1"
          >s</template
        >
      </span>
      <span class="md-icon md-icon--sm">chevron_right</span>
    </button>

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
          <article
            v-for="product in visibleProducts"
            :key="product.id"
            class="card"
            :class="{ 'card--off': isSoldOut(product) }"
          >
            <button
              type="button"
              class="card__img"
              :aria-label="`View ${product.name} details`"
              @click="openProductInfo(product)"
            >
              <img
                v-if="product.imageUrl"
                :src="product.imageUrl"
                :alt="product.name"
                loading="lazy"
              />
              <span v-else class="card__icon material-symbols-rounded">
                {{ categoryIcon(product.categoryId) }}
              </span>
              <span v-if="isSoldOut(product)" class="card__badge">Sold out</span>
            </button>
            <div class="card__body">
              <button
                type="button"
                class="card__name"
                :title="product.name"
                @click="openProductInfo(product)"
              >
                {{ product.name }}
              </button>
              <div class="card__meta">
                <span class="card__price">{{ formatMoney(product.priceFen) }}</span>
                <button
                  type="button"
                  class="card__add"
                  :aria-label="`Add ${product.name} to cart`"
                  :disabled="isSoldOut(product)"
                  @click="addProduct(product)"
                >
                  <span class="material-symbols-rounded">add</span>
                </button>
              </div>
            </div>
          </article>
        </div>

        <van-empty
          v-if="!loading && visibleProducts.length === 0"
          description="No products found"
        />
      </div>

      <aside class="cartpanel">
        <div class="cartpanel__head">
          <span>Cart</span>
          <div class="cartpanel__head-actions">
            <button
              v-if="cart.heldCount > 0"
              type="button"
              class="m3-chip cartpanel__held"
              @click="openHeld"
            >
              Held · {{ cart.heldCount }}
            </button>
            <span class="cartpanel__count">{{ cart.count }}</span>
          </div>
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
            <span>Use + on a product to add it.</span>
          </div>
        </div>
        <div class="cartpanel__foot">
          <div class="cartpanel__total">
            <span>Total</span>
            <strong>{{ formatMoney(cart.subtotalFen) }}</strong>
          </div>
          <div class="cartpanel__actions">
            <button
              type="button"
              class="m3-btn m3-btn--outlined"
              :disabled="cart.count === 0"
              @click="onHoldSale"
            >
              Hold
            </button>
            <button
              type="button"
              class="m3-btn m3-btn--filled"
              :disabled="cart.count === 0"
              @click="goCheckout"
            >
              Checkout
            </button>
          </div>
        </div>
      </aside>
    </div>

    <div v-if="cart.count > 0" class="cartbar">
      <button
        type="button"
        class="cartbar__summary"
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
        class="m3-icon-btn cartbar__hold"
        aria-label="Hold sale"
        @click="onHoldSale"
      >
        <span class="md-icon">pause_circle</span>
      </button>
      <button
        type="button"
        class="m3-btn m3-btn--filled cartbar__checkout"
        @click="goCheckout"
      >
        Checkout
      </button>
    </div>

    <van-popup
      v-model:show="showHeld"
      position="bottom"
      round
      class="held-popup"
    >
      <div v-sheet-drag="() => (showHeld = false)" class="held">
        <span class="held__handle" />
        <div class="held__head">
          <h2>Held sales</h2>
          <button
            type="button"
            class="m3-icon-btn"
            aria-label="Close held sales"
            @click="showHeld = false"
          >
            <span class="md-icon">close</span>
          </button>
        </div>
        <p class="md-support held__support">
          Saved on this terminal. Resuming puts the items back in the cart.
        </p>
        <div v-if="cart.heldCount === 0" class="held__empty">
          <span class="md-icon">pause_circle</span>
          <span>No held sales</span>
        </div>
        <ul v-else class="held__list">
          <li v-for="held in cart.heldSorted" :key="held.id" class="held__item">
            <div class="held__info">
              <span class="held__time">{{ heldTimeLabel(held.heldAt) }}</span>
              <span class="held__meta">
                {{ held.count }} item(s) · {{ formatMoney(held.totalFen) }}
              </span>
              <span class="held__names">
                {{ held.items.map((item) => item.name).join(', ') }}
              </span>
            </div>
            <div class="held__actions">
              <button
                type="button"
                class="m3-btn m3-btn--tonal held__btn"
                @click="onResumeHeld(held.id)"
              >
                Resume
              </button>
              <button
                type="button"
                class="m3-icon-btn held__delete"
                aria-label="Delete held sale"
                @click="onDiscardHeld(held.id)"
              >
                <span class="md-icon md-icon--sm">delete</span>
              </button>
            </div>
          </li>
        </ul>
      </div>
    </van-popup>

    <van-popup
      v-model:show="showProductInfo"
      class="productinfo-popup"
      position="bottom"
      round>
      <div v-if="selectedProduct" class="productinfo" v-sheet-drag="() => (showProductInfo = false)">
        <span class="productinfo__handle" />
        <div class="productinfo__hero">
          <img
            v-if="selectedProduct.imageUrl"
            :src="selectedProduct.imageUrl"
            :alt="selectedProduct.name"
          />
          <span v-else class="productinfo__icon material-symbols-rounded">
            {{ categoryIcon(selectedProduct.categoryId) }}
          </span>
          <button
            type="button"
            class="m3-icon-btn productinfo__close"
            aria-label="Close product details"
            @click="showProductInfo = false"
          >
            <span class="md-icon">close</span>
          </button>
        </div>

        <div class="productinfo__body">
          <div class="productinfo__eyebrow">
            {{ categoryName(selectedProduct) }}
          </div>
          <h2 class="productinfo__title">{{ selectedProduct.name }}</h2>
          <div class="productinfo__price">
            {{ formatMoney(selectedProduct.priceFen) }}
          </div>
          <span
            class="productinfo__stock"
            :class="{ 'productinfo__stock--out': isSoldOut(selectedProduct) }"
          >
            {{ productStockLabel(selectedProduct) }}
          </span>

          <div class="productinfo__specs">
            <div class="productinfo__spec productinfo__spec--wide">
              <span class="productinfo__spec-label">Product #</span>
              <span class="productinfo__spec-value">#{{ selectedProduct.id }}</span>
            </div>
            <div class="productinfo__spec">
              <span class="productinfo__spec-label">Unit</span>
              <span class="productinfo__spec-value">{{ selectedProduct.unit || 'pc' }}</span>
            </div>
            <div class="productinfo__spec">
              <span class="productinfo__spec-label">Barcode</span>
              <span class="productinfo__spec-value">{{ selectedProduct.barcode || '—' }}</span>
            </div>
          </div>
        </div>

        <div class="productinfo__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined"
            @click="showProductInfo = false"
          >
            Close
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled"
            :disabled="isSoldOut(selectedProduct)"
            @click="addFromProductInfo"
          >
            Add to cart
          </button>
        </div>
      </div>
    </van-popup>

    <BarcodeScanner
      v-model:show="showScanner"
      @detected="addByBarcode"
      @error="onScanError"
    />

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
  font-size: 0.8125rem;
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
  font-size: 0.875rem;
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
  font-size: 0.75rem;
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
  font-size: 0.8125rem;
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
  font-size: 0.75rem;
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
  font-size: 1.125rem;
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
  font-size: 0.75rem;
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
  gap: 12px;
  min-height: 64px;
  padding: 8px 12px;
  background: var(--md-surface);
}

.register__appbar-brand {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 10px;
}

.register__logo {
  flex: none;
  width: 32px;
  height: 32px;
  object-fit: contain;
}

.register__appbar-brand h1 {
  margin: 0;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 1.25rem;
  line-height: 1.5rem;
  font-weight: 500;
  color: var(--md-on-surface);
}

/* 收银员姓名与工号贴在页头右侧，两行右对齐 */
.register__appbar-meta {
  flex: none;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
  min-width: 0;
  max-width: 48%;
}

.register__appbar-meta span {
  max-width: 100%;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 0.75rem;
  line-height: 1rem;
  color: var(--md-on-surface-variant);
}

.register__cashier-name {
  color: var(--md-on-surface);
  font-weight: 600;
}

.register__cashier-account {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  letter-spacing: 0.02em;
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
  font-size: 0.8125rem;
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
  font-size: 1rem;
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
  font-size: 0.875rem;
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
  grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
  gap: 8px;
  padding: 12px 12px 20px;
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
  box-shadow: 0 1px 2px rgb(0 0 0 / 5%);
  transition:
    transform var(--md-duration-short) var(--md-ease-spring),
    box-shadow var(--md-duration-short) var(--md-ease-standard);
}

.card:hover {
  transform: translateY(-1px);
  box-shadow: 0 3px 12px rgb(0 0 0 / 10%);
}

.card--off {
  opacity: 0.5;
}

.card__img {
  position: relative;
  width: 100%;
  height: auto;
  min-height: 0;
  aspect-ratio: 1 / 1;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  background: var(--md-surface-container-high);
  cursor: pointer;
  overflow: hidden;
}

.card__img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform var(--md-duration-medium) var(--md-ease-standard);
}

.card__img:hover img {
  transform: scale(1.04);
}

.card__icon {
  font-size: 40px;
  color: var(--md-on-surface-variant);
  opacity: 0.65;
}

.card__badge {
  position: absolute;
  top: 6px;
  right: 6px;
  padding: 3px 6px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.5625rem;
  line-height: 0.75rem;
  font-weight: 600;
}

.card__body {
  display: flex;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
  padding: 7px 7px 8px;
}

.card__name {
  min-height: 36px;
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  font-size: 0.8125rem;
  line-height: 1.125rem;
  font-weight: 600;
  text-align: left;
  white-space: normal;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  cursor: pointer;
}

.card__meta {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  min-width: 0;
  gap: 3px;
}

.card__price {
  flex: 1 1 auto;
  min-width: 0;
  margin: 0;
  color: var(--md-primary);
  font-size: 0.8125rem;
  line-height: 1.125rem;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}

/* Visual circle stays compact; ::after widens the touch area to 44px. */
.card__add {
  position: relative;
  flex: 0 0 auto;
  width: 28px;
  height: 28px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0;
  border: 0;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  cursor: pointer;
  transition: transform var(--md-duration-short) var(--md-ease-spring);
}

.card__add::after {
  content: '';
  position: absolute;
  inset: -8px;
}

.card__add:active {
  transform: scale(0.92);
}

.card__add .material-symbols-rounded {
  font-size: 18px;
}

.card__add:disabled {
  opacity: 0.45;
  cursor: not-allowed;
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
  font-size: 0.75rem;
  line-height: 1rem;
}

.cartbar__total {
  color: var(--md-on-surface);
  font-size: 1rem;
  line-height: 1.375rem;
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
  font-size: 1.125rem;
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
  font-size: 0.75rem;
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
  font-size: 1.375rem;
}

.cartpanel__head-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.cartpanel__held {
  height: 32px;
  padding: 0 12px;
  font-size: 0.75rem;
}

.cartpanel__actions {
  display: flex;
  gap: 10px;
}

.cartpanel__actions .m3-btn {
  flex: 1;
  min-width: 0;
  min-height: 48px;
}

/* 挂单入口（移动端在购物车条的上方/条内） */
.register__held-bar {
  display: flex;
  align-items: center;
  gap: 8px;
  width: calc(100% - 32px);
  min-height: 44px;
  margin: 0 16px 8px;
  padding: 0 14px;
  border: 1px solid var(--md-outline-variant);
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-family: inherit;
  font-size: 0.8125rem;
  font-weight: 600;
  cursor: pointer;
}

.register__held-text {
  flex: 1;
  text-align: left;
}

.cartbar__hold {
  flex: 0 0 auto;
  width: 48px;
  height: 48px;
  color: var(--md-on-surface-variant);
}

/* 挂单列表弹层 */
.held {
  display: flex;
  flex-direction: column;
  max-height: 80vh;
  padding-bottom: calc(12px + var(--cobra-safe-bottom));
  border-radius: 28px 28px 0 0;
  background: var(--md-surface-container-low);
}

.held__handle {
  flex: 0 0 auto;
  width: 40px;
  height: 4px;
  margin: 10px auto 6px;
  border-radius: 999px;
  background: var(--md-outline-variant);
}

.held__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 4px 12px 0 20px;
}

.held__head h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 600;
}

.held__support {
  margin: 4px 20px 10px;
  color: var(--md-on-surface-variant);
}

.held__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 32px 0 40px;
  color: var(--md-on-surface-variant);
}

.held__list {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  margin: 0;
  padding: 0 12px 8px;
  list-style: none;
}

.held__item {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
}

.held__item + .held__item {
  margin-top: 8px;
}

.held__info {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.held__time {
  font-size: 0.875rem;
  font-weight: 600;
}

.held__meta {
  font-size: 0.75rem;
  color: var(--md-on-surface-variant);
  font-variant-numeric: tabular-nums;
}

.held__names {
  font-size: 0.75rem;
  color: var(--md-on-surface-variant);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.held__actions {
  display: flex;
  align-items: center;
  gap: 4px;
}

.held__btn {
  min-height: 40px;
  padding: 0 16px;
}

.held__delete {
  width: 40px;
  height: 40px;
  color: var(--md-error);
}

.productinfo {
  display: flex;
  flex-direction: column;
  max-height: 90vh;
  background: var(--md-surface-container-low);
  border-radius: 28px 28px 0 0;
  overflow: hidden;
}

.productinfo__handle {
  flex: 0 0 auto;
  width: 40px;
  height: 4px;
  margin: 10px auto 8px;
  border-radius: 999px;
  background: var(--md-outline-variant);
}

.productinfo__hero {
  position: relative;
  flex: 0 0 auto;
  width: calc(100% - 32px);
  max-height: 260px;
  margin: 0 16px;
  aspect-ratio: 16 / 10;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-high);
  overflow: hidden;
}

.productinfo__hero img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.productinfo__icon {
  font-size: 72px;
  color: var(--md-on-surface-variant);
  opacity: 0.6;
}

.productinfo__close {
  position: absolute;
  top: 8px;
  right: 8px;
  width: 36px;
  height: 36px;
  background: rgb(255 255 255 / 82%);
  color: var(--md-on-surface);
  backdrop-filter: blur(8px);
}

.productinfo__body {
  flex: 1 1 auto;
  min-height: 0;
  padding: 16px 20px 6px;
  overflow-y: auto;
}

.productinfo__eyebrow {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
  font-weight: 600;
  letter-spacing: 0.08em;
  text-transform: uppercase;
}

.productinfo__title {
  margin: 2px 0 4px;
  color: var(--md-on-surface);
  font-size: 1.625rem;
  line-height: 2rem;
  font-weight: 600;
}

.productinfo__price {
  color: var(--md-primary);
  font-size: 1.25rem;
  line-height: 1.625rem;
  font-weight: 700;
}

.productinfo__stock {
  display: inline-flex;
  align-items: center;
  margin-top: 8px;
  padding: 4px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 0.75rem;
  font-weight: 600;
}

.productinfo__stock--out {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.productinfo__specs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 8px;
  margin-top: 16px;
}

.productinfo__spec {
  display: flex;
  flex-direction: column;
  gap: 2px;
  padding: 10px 12px;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container);
}

.productinfo__spec--wide {
  grid-column: 1 / -1;
}

.productinfo__spec-label {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
}

.productinfo__spec-value {
  color: var(--md-on-surface);
  font-size: 0.875rem;
  line-height: 1.25rem;
  font-weight: 600;
  overflow-wrap: anywhere;
}

.productinfo__actions {
  flex: 0 0 auto;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 20px calc(16px + var(--cobra-safe-bottom));
  border-top: 1px solid var(--md-outline-variant);
  background: var(--md-surface-container-low);
}

@media (min-width: 600px) {
  .grid {
    grid-template-columns: repeat(5, minmax(0, 1fr));
  }
}

@media (min-width: 1024px) {
  /* 桌面端按柜台 POS 排布：页头 + 搜索 + 分类栏 + 商品区 + 常驻购物车 */
  .register__held-bar {
    display: none;
  }
  .register {
    --reg-pad: 24px;
    --reg-gap: 16px;
    --reg-cats: 208px;
    --reg-cart: 360px;
    width: 100%;
    height: 100vh;
    height: 100dvh;
    padding-bottom: 0;
    background: var(--md-surface);
    overflow: hidden;
  }

  .register__appbar {
    position: static;
    top: auto;
    flex: none;
    height: 64px;
    padding: 0 var(--reg-pad);
    border-bottom: 1px solid var(--md-outline-variant);
    background: var(--md-surface);
  }

  .register__appbar-brand {
    flex: none;
    align-items: center;
    gap: 10px;
  }

  .register__appbar h1 {
    font-size: 1.125rem;
    line-height: 1.2;
  }

  .register__appbar-meta {
    flex-direction: row;
    align-items: baseline;
    gap: 10px;
    margin-left: auto;
    max-width: none;
  }

  .register__appbar-meta .register__cashier-name {
    font-size: 0.875rem;
    line-height: 1.25rem;
  }

  .register__appbar-meta .register__cashier-account {
    font-size: 0.8125rem;
    line-height: 1.25rem;
  }

  .register__offline {
    flex: none;
    margin: 0 var(--reg-pad);
  }

  .register__search {
    flex: none;
    height: 52px;
    margin: 12px calc(var(--reg-pad) + var(--reg-cart) + var(--reg-gap)) 12px
      calc(var(--reg-pad) + var(--reg-cats) + var(--reg-gap));
    max-width: none;
  }

  .register__body {
    flex: 1;
    min-height: 0;
    flex-direction: row;
    gap: var(--reg-gap);
    padding: 0 var(--reg-pad) var(--reg-pad);
  }

  .cats {
    flex: 0 0 var(--reg-cats);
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
    grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
    gap: 12px;
    padding: 0;
  }

  .card__img {
    height: auto;
    aspect-ratio: 1 / 1;
  }

  .card__body {
    gap: 6px;
    padding: 10px 10px 12px;
  }

  .card__name {
    min-height: 38px;
    font-size: 0.875rem;
    line-height: 1.1875rem;
  }

  .card__price {
    font-size: 0.8125rem;
    line-height: 1.125rem;
  }

  .card__add {
    width: 28px;
    height: 28px;
  }

  .card__add .material-symbols-rounded {
    font-size: 20px;
  }

  .cartpanel {
    display: flex;
    flex-direction: column;
    flex: 0 0 var(--reg-cart);
    max-width: var(--reg-cart);
    overflow: hidden;
  }

  .cartbar {
    display: none;
  }
}
</style>

<style>
.productinfo-popup {
  right: 0;
  max-width: 720px;
  margin-right: auto;
  margin-left: auto;
}
</style>
