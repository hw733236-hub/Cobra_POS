<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import { getProduct, removeProduct, type ProductDto } from '@/api/products';
import { useAuthStore } from '@/stores/auth';
import { formatMoney } from '@/utils/money';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const isManager = computed(() => auth.role === 'manager');
const product = ref<ProductDto | null>(null);
const loading = ref(false);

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

async function takeOffShelf(): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Take off shelf',
      message: 'This product will be hidden from the register.',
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
  <div class="page page--narrow">
    <van-nav-bar title="Product Detail" left-arrow @click-left="router.back()" />

    <div class="page__body">
      <template v-if="product">
        <div class="hero">
          <img v-if="product.imageUrl" :src="product.imageUrl" :alt="product.name" />
          <span v-else class="hero__noimg">No Image</span>
        </div>

        <div class="headline">
          <div class="headline__name">{{ product.name }}</div>
          <div class="headline__price">{{ formatMoney(product.priceFen) }}</div>
          <div class="headline__meta">
            {{ product.category?.name || 'Uncategorized' }}
          </div>
        </div>

        <van-cell-group inset>
          <van-cell title="Stock" :value="String(product.stock)" />
          <van-cell title="Safety stock" :value="String(product.safetyStock)" />
          <van-cell title="Cost" :value="formatMoney(product.costFen)" />
          <van-cell title="Unit" :value="product.unit || '-'" />
          <van-cell title="Barcode" :value="product.barcode || '-'" />
          <van-cell title="On sale" :value="product.onSale ? 'Yes' : 'No'" />
        </van-cell-group>

        <div v-if="isManager" class="actions">
          <van-button type="primary" block @click="goEdit">Edit</van-button>
          <van-button
            v-if="product.onSale"
            type="danger"
            block
            plain
            @click="takeOffShelf"
          >
            Take Off Shelf
          </van-button>
        </div>
      </template>

      <van-empty v-else-if="!loading" description="Product not found" />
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
  font-size: 20px;
  font-weight: 600;
  color: var(--cobra-text);
}

.headline__price {
  margin-top: 4px;
  font-size: 18px;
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
