<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showFailToast, showSuccessToast } from 'vant';
import type { UploaderFileListItem } from 'vant';

import { listCategories, type CategoryDto } from '@/api/categories';
import {
  createProduct,
  getProduct,
  updateProduct,
  type ProductPayload,
} from '@/api/products';
import { uploadImage } from '@/api/uploads';
import { useAuthStore } from '@/stores/auth';

const route = useRoute();
const router = useRouter();
const auth = useAuthStore();

const editingId = computed<number | null>(() => {
  const raw = route.params.id;
  return raw ? Number(raw) : null;
});
const isEdit = computed(() => editingId.value !== null);

const categories = ref<CategoryDto[]>([]);
const saving = ref(false);
const uploading = ref(false);
const fileList = ref<UploaderFileListItem[]>([]);
const showCategoryPicker = ref(false);

const form = ref({
  name: '',
  categoryId: '0',
  priceFen: '',
  costFen: '0',
  stock: '0',
  safetyStock: '0',
  unit: '',
  barcode: '',
  imageUrl: '',
  onSale: true,
});

const categoryColumns = computed(() => [
  { text: 'Uncategorized', value: 0 },
  ...categories.value.map((category) => ({
    text: category.name,
    value: category.id,
  })),
]);

const categoryName = computed(() => {
  const id = Number(form.value.categoryId);
  if (!id) {
    return 'Uncategorized';
  }
  return categories.value.find((category) => category.id === id)?.name ?? 'Uncategorized';
});

function goBack(): void {
  router.back();
}

async function load(): Promise<void> {
  try {
    categories.value = await listCategories();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  }

  if (!isEdit.value || editingId.value === null) {
    return;
  }
  try {
    const product = await getProduct(editingId.value);
    form.value = {
      name: product.name,
      categoryId: String(product.categoryId ?? 0),
      priceFen: String(product.priceFen),
      costFen: String(product.costFen),
      stock: String(product.stock),
      safetyStock: String(product.safetyStock),
      unit: product.unit ?? '',
      barcode: product.barcode ?? '',
      imageUrl: product.imageUrl,
      onSale: product.onSale,
    };
    fileList.value = product.imageUrl
      ? [{ url: product.imageUrl, isImage: true }]
      : [];
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  }
}

onMounted(async () => {
  if (auth.role !== 'manager') {
    showFailToast('No permission');
    await router.replace('/products');
    return;
  }
  await load();
});

function onCategoryConfirm(payload: {
  selectedValues: (string | number)[];
}): void {
  const value = payload.selectedValues[0];
  form.value.categoryId = value === undefined ? '0' : String(value);
  showCategoryPicker.value = false;
}

async function onAfterRead(
  item: UploaderFileListItem | UploaderFileListItem[],
): Promise<void> {
  const target = Array.isArray(item) ? item[0] : item;
  if (!target?.file) {
    return;
  }
  uploading.value = true;
  try {
    const res = await uploadImage(target.file);
    form.value.imageUrl = res.url;
    fileList.value = [{ url: res.url, isImage: true }];
    showSuccessToast('Image uploaded');
  } catch (error) {
    fileList.value = [];
    showFailToast(error instanceof Error ? error.message : 'Upload failed');
  } finally {
    uploading.value = false;
  }
}

async function onSave(): Promise<void> {
  const name = form.value.name.trim();
  if (!name) {
    showFailToast('Please enter a product name');
    return;
  }
  const priceFen = Number(form.value.priceFen);
  if (!Number.isInteger(priceFen) || priceFen <= 0) {
    showFailToast('Price must be greater than 0');
    return;
  }
  const costFen = Number(form.value.costFen) || 0;
  const stock = Number(form.value.stock) || 0;
  const safetyStock = Number(form.value.safetyStock) || 0;
  if (costFen < 0 || stock < 0 || safetyStock < 0) {
    showFailToast('Numbers cannot be negative');
    return;
  }

  const categoryId = Number(form.value.categoryId);
  const payload: ProductPayload = {
    name,
    priceFen,
    costFen,
    stock,
    safetyStock,
    unit: form.value.unit.trim(),
    barcode: form.value.barcode.trim(),
    imageUrl: form.value.imageUrl,
    onSale: form.value.onSale,
  };
  if (categoryId > 0) {
    payload.categoryId = categoryId;
  }

  saving.value = true;
  try {
    if (isEdit.value && editingId.value !== null) {
      await updateProduct(editingId.value, payload);
      showSuccessToast('Product updated');
      await router.replace(`/products/${editingId.value}`);
    } else {
      const created = await createProduct(payload);
      showSuccessToast('Product created');
      await router.replace(`/products/${created.id}`);
    }
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="page page--narrow">
    <van-nav-bar
      :title="isEdit ? 'Edit Product' : 'New Product'"
      left-arrow
      @click-left="goBack"
    >
      <template #right>
        <span class="nav-action" @click="onSave">Save</span>
      </template>
    </van-nav-bar>

    <div class="page__body">
      <van-cell-group inset>
        <van-field v-model="form.name" label="Name" placeholder="Product name" />
        <van-cell
          title="Category"
          :value="categoryName"
          is-link
          @click="showCategoryPicker = true"
        />
        <van-field
          v-model="form.priceFen"
          type="digit"
          label="Price"
          placeholder="MMK"
        />
        <van-field v-model="form.costFen" type="digit" label="Cost" placeholder="MMK" />
        <van-field v-model="form.stock" type="digit" label="Stock" placeholder="0" />
        <van-field
          v-model="form.safetyStock"
          type="digit"
          label="Safety stock"
          placeholder="0"
        />
        <van-field v-model="form.unit" label="Unit" placeholder="pc" />
        <van-field v-model="form.barcode" label="Barcode" placeholder="Optional" />
        <van-cell title="On sale">
          <template #value>
            <van-switch v-model="form.onSale" size="20" />
          </template>
        </van-cell>
      </van-cell-group>

      <div class="uploader">
        <div class="uploader__label">Image</div>
        <van-uploader
          v-model="fileList"
          :max-count="1"
          :after-read="onAfterRead"
          :disabled="uploading"
        />
        <div v-if="uploading" class="uploader__hint">Uploading…</div>
      </div>

      <div class="actions">
        <van-button block type="primary" :loading="saving" @click="onSave">
          Save
        </van-button>
      </div>
    </div>

    <van-popup v-model:show="showCategoryPicker" position="bottom" round>
      <van-picker
        :columns="categoryColumns"
        @confirm="onCategoryConfirm"
        @cancel="showCategoryPicker = false"
      />
    </van-popup>
  </div>
</template>

<style scoped>
.nav-action {
  color: var(--cobra-primary);
  font-size: 14px;
}

.uploader {
  margin: 20px 16px 0;
}

.uploader__label {
  margin-bottom: 8px;
  color: var(--cobra-text-muted);
  font-size: 13px;
}

.uploader__hint {
  margin-top: 8px;
  color: var(--cobra-text-muted);
  font-size: 12px;
}

.actions {
  margin: 24px 0 16px;
}
</style>
