<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  getProduct,
  removeProduct,
  updateProduct,
  type ProductDto,
} from '@/api/products';
import { useAuthStore } from '@/stores/auth';
import { formatMoney } from '@/utils/money';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const isManager = computed(() => auth.role === 'manager');
const product = ref<ProductDto | null>(null);
const loading = ref(false);
const saleSaving = ref(false);

const id = computed(() => Number(route.params.id));

async function load(): Promise<void> {
  loading.value = true;
  try {
    product.value = await getProduct(id.value);
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  void load();
});

function goEdit(): void {
  void router.push(`/products/${id.value}/edit`);
}

async function toggleOnSale(next: boolean): Promise<void> {
  if (!product.value || saleSaving.value) {
    return;
  }
  if (!next) {
    await takeOffShelf();
    return;
  }
  saleSaving.value = true;
  try {
    product.value = await updateProduct(id.value, { onSale: true });
    showSuccessToast('Product is on sale');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Update failed');
  } finally {
    saleSaving.value = false;
  }
}

async function takeOffShelf(): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Take off shelf',
      message: 'This product will be hidden from the register.',
      confirmButtonText: 'Take off shelf',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  try {
    await removeProduct(id.value);
    showSuccessToast('Product taken off shelf');
    await load();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Failed');
  }
}
</script>

<template>
  <div class="page page--narrow pdetail">
    <header class="pdetail__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back to products"
        @click="router.back()"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="pdetail__appbar-title">
        <h1>Product detail</h1>
        <span>{{ product?.name || 'Loading…' }}</span>
      </div>
      <button
        v-if="isManager && product"
        type="button"
        class="m3-icon-btn"
        aria-label="Edit product"
        @click="goEdit"
      >
        <span class="md-icon">edit</span>
      </button>
    </header>

    <main v-if="product" class="pdetail__main">
      <div class="pdetail__hero">
        <img
          v-if="product.imageUrl"
          :src="product.imageUrl"
          :alt="product.name"
        />
        <span v-else class="pdetail__hero-icon material-symbols-rounded">
          inventory_2
        </span>
        <span v-if="!product.onSale" class="pdetail__hero-badge">Off sale</span>
      </div>

      <div class="pdetail__headline">
        <div class="pdetail__headline-main">
          <div>
            <h2>{{ product.name }}</h2>
            <span class="pdetail__category">
              {{ product.category?.name || 'Uncategorized' }}
            </span>
          </div>
          <span class="pdetail__price">{{ formatMoney(product.priceFen) }}</span>
        </div>
      </div>

      <section class="pdetail__section">
        <div class="pdetail__section-head">
          <h3>Stock</h3>
        </div>
        <div class="pdetail__card">
          <div class="pdetail__row">
            <span>In stock</span>
            <span
              class="pdetail__stock"
              :class="{ 'pdetail__stock--low': product.stock <= 0 }"
              >{{ product.stock }}</span
            >
          </div>
          <div class="pdetail__row">
            <span>Safety stock</span>
            <span>{{ product.safetyStock }}</span>
          </div>
          <div class="pdetail__row">
            <span>Cost</span>
            <span>{{ formatMoney(product.costFen) }}</span>
          </div>
          <div class="pdetail__row">
            <span>Unit</span>
            <span>{{ product.unit || '-' }}</span>
          </div>
        </div>
      </section>

      <section class="pdetail__section">
        <div class="pdetail__section-head">
          <h3>Details</h3>
        </div>
        <div class="pdetail__card">
          <div class="pdetail__row">
            <span>Barcode</span>
            <span class="pdetail__mono">{{ product.barcode || '-' }}</span>
          </div>
          <div class="pdetail__row">
            <span>Product ID</span>
            <span class="pdetail__mono">#{{ product.id }}</span>
          </div>
          <label class="pdetail__row pdetail__row--switch">
            <span>
              <span class="pdetail__row-title">On sale</span>
              <span class="pdetail__row-support"
                >Available on the register</span
              >
            </span>
            <van-switch
              :model-value="product.onSale"
              :loading="saleSaving"
              :disabled="!isManager"
              @update:model-value="toggleOnSale"
            />
          </label>
        </div>
      </section>

      <div v-if="isManager" class="pdetail__actions">
        <button type="button" class="m3-btn m3-btn--filled m3-btn--block" @click="goEdit">
          <span class="md-icon">edit</span>
          Edit product
        </button>
        <button
          v-if="product.onSale"
          type="button"
          class="m3-btn m3-btn--outlined-danger m3-btn--block pdetail__delete"
          @click="takeOffShelf"
        >
          Delete product
        </button>
      </div>
    </main>

    <div v-else-if="!loading" class="pdetail__empty">
      <span class="md-icon pdetail__empty-icon">inventory_2</span>
      <h2>Product not found</h2>
      <p class="md-support">It may have been removed from the catalog.</p>
    </div>
  </div>
</template>

<style scoped>
.hero {
  width: 100%;
  height: 220px;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #f2f3f5;
  border-radius: var(--cobra-radius);
  overflow: hidden;
}

.hero img {
  width: 100%;
  height: 100%;
  object-fit: contain;
}

.hero__noimg {
  color: var(--cobra-text-muted);
}

.headline {
  padding: 16px 4px;
}

.headline__name {
  font-size: 1.25rem;
  font-weight: 600;
  color: var(--cobra-text);
}

.headline__price {
  margin-top: 4px;
  font-size: 1.125rem;
  font-weight: 600;
  color: var(--cobra-primary);
}

.headline__meta {
  margin-top: 2px;
  color: var(--cobra-text-muted);
}

.actions {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin-top: 20px;
}
</style>

<style scoped>
.pdetail {
  padding-bottom: calc(24px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.pdetail__appbar {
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

.pdetail__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.pdetail__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.pdetail__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.pdetail__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.pdetail__hero {
  position: relative;
  width: 100%;
  height: 240px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container);
  overflow: hidden;
}

.pdetail__hero img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pdetail__hero-icon {
  font-size: 64px;
  color: var(--md-on-surface-variant);
  opacity: 0.5;
}

.pdetail__hero-badge {
  position: absolute;
  top: 12px;
  right: 12px;
  padding: 4px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.75rem;
  font-weight: 600;
  text-transform: uppercase;
}

.pdetail__headline {
  padding: 20px 4px 8px;
}

.pdetail__headline-main {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 16px;
}

.pdetail__headline-main h2 {
  margin: 0;
  font-size: 1.625rem;
  line-height: 2rem;
  font-weight: 600;
  letter-spacing: -0.3px;
}

.pdetail__category {
  display: inline-block;
  margin-top: 6px;
  padding: 3px 10px;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 0.75rem;
  font-weight: 500;
}

.pdetail__price {
  flex: 0 0 auto;
  color: var(--md-primary);
  font-size: 1.375rem;
  font-weight: 600;
}

.pdetail__section {
  margin-top: 20px;
}

.pdetail__section-head {
  margin: 0 4px 8px;
}

.pdetail__section-head h3 {
  margin: 0;
  font-size: 1rem;
  font-weight: 500;
}

.pdetail__card {
  padding: 8px 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.pdetail__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  padding: 12px 0;
  color: var(--md-on-surface-variant);
  font-size: 0.875rem;
}

.pdetail__row + .pdetail__row {
  border-top: 1px solid var(--md-outline-variant);
}

.pdetail__row span:last-child {
  color: var(--md-on-surface);
  font-weight: 500;
  text-align: right;
}

.pdetail__stock--low {
  color: var(--md-error) !important;
}

.pdetail__mono {
  font-family: ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  font-size: 0.8125rem;
}

.pdetail__row--switch {
  align-items: center;
}

.pdetail__row--switch > span:first-child {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}

.pdetail__row-title {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
}

.pdetail__row-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.pdetail__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 28px;
}

.pdetail__delete {
  color: var(--md-error);
}

.pdetail__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px 24px;
  text-align: center;
}

.pdetail__empty-icon {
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

.pdetail__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.pdetail__empty .md-support {
  margin: 0;
}

@media (min-width: 1024px) {
  .pdetail__appbar {
    padding: 8px 24px;
  }

  .pdetail__main {
    padding-top: 16px;
  }
}
</style>

