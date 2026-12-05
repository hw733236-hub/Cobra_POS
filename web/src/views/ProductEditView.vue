<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';
import type { UploaderFileListItem } from 'vant';

import { listCategories, type CategoryDto } from '@/api/categories';
import {
  createProduct,
  getProduct,
  removeProduct,
  updateProduct,
  type ProductPayload,
} from '@/api/products';
import { uploadImage } from '@/api/uploads';
import ImageCropper from '@/components/ImageCropper.vue';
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
const showCropper = ref(false);
const cropperFile = ref<File | null>(null);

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
  if (!auth.isManagerOrAbove) {
    showFailToast('No permission');
    await router.replace('/products');
    return;
  }
  await load();
});

async function onAfterRead(
  item: UploaderFileListItem | UploaderFileListItem[],
): Promise<void> {
  const target = Array.isArray(item) ? item[0] : item;
  if (!target?.file) {
    return;
  }
  // 先进入裁剪，确认方图后再上传（PRD 4.9「可裁剪」）
  cropperFile.value = target.file;
  showCropper.value = true;
}

function onCropCancel(): void {
  showCropper.value = false;
  cropperFile.value = null;
  fileList.value = form.value.imageUrl
    ? [{ url: form.value.imageUrl, isImage: true }]
    : [];
}

/** 画布导出成功后组件会关闭弹层，此时不要回滚已选文件 */
let cropAccepted = false;

watch(showCropper, (open) => {
  if (open) {
    cropAccepted = false;
    return;
  }
  if (!cropAccepted) {
    onCropCancel();
  }
});

async function onCropped(file: File): Promise<void> {
  cropAccepted = true;
  showCropper.value = false;
  cropperFile.value = null;
  uploading.value = true;
  try {
    const res = await uploadImage(file);
    form.value.imageUrl = res.url;
    fileList.value = [{ url: res.url, isImage: true }];
    showSuccessToast('Image uploaded');
  } catch (error) {
    fileList.value = form.value.imageUrl
      ? [{ url: form.value.imageUrl, isImage: true }]
      : [];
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

async function onDelete(): Promise<void> {
  if (!isEdit.value || editingId.value === null) {
    return;
  }
  try {
    await showConfirmDialog({
      title: 'Delete product',
      message: 'This product will be removed from the register catalog.',
      confirmButtonText: 'Delete',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  try {
    await removeProduct(editingId.value);
    showSuccessToast('Product deleted');
    await router.replace('/products');
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Delete failed');
  }
}
</script>

<template>
  <div class="page page--narrow pedit">
    <header class="pedit__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Close"
        @click="goBack"
      >
        <span class="md-icon">close</span>
      </button>
      <div class="pedit__appbar-title">
        <h1>{{ isEdit ? 'Edit product' : 'New product' }}</h1>
        <span>{{ isEdit ? 'Update the catalog item' : 'Add to the catalog' }}</span>
      </div>
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Save product"
        :disabled="saving"
        @click="onSave"
      >
        <span class="md-icon">save</span>
      </button>
    </header>

    <main class="pedit__main">
      <section class="pedit__media">
        <div class="pedit__media-preview">
          <img
            v-if="form.imageUrl"
            :src="form.imageUrl"
            alt="Product image"
          />
          <span v-else class="md-icon pedit__media-icon">add</span>
        </div>
        <div class="pedit__media-body">
          <div class="pedit__media-title">Product image</div>
          <div class="pedit__media-support">Square image, up to 2 MB · crop after choosing.</div>
          <van-uploader
            v-model="fileList"
            :max-count="1"
            :after-read="onAfterRead"
            :disabled="uploading"
            @delete="form.imageUrl = ''"
          />
          <div v-if="uploading" class="pedit__media-support">Uploading…</div>
        </div>
      </section>

      <section class="pedit__section">
        <div class="pedit__section-head">
          <h2>Product information</h2>
        </div>
        <div class="pedit__fields">
          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">tag</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Product name</span>
              <input
                v-model="form.name"
                class="m3-field__input"
                type="text"
                placeholder="e.g. Iced latte"
              />
            </span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded"
              >payments</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Price (MMK)</span>
              <input
                v-model="form.priceFen"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">category</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Category</span>
              <select v-model="form.categoryId" class="m3-field__input pedit__select">
                <option value="0">Uncategorized</option>
                <option
                  v-for="category in categories"
                  :key="category.id"
                  :value="String(category.id)"
                >
                  {{ category.name }}
                </option>
              </select>
            </span>
            <span class="md-icon pedit__select-arrow">arrow_drop_down</span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">inventory_2</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Stock</span>
              <input
                v-model="form.stock"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">qr_code</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Barcode</span>
              <input
                v-model="form.barcode"
                class="m3-field__input"
                type="text"
                placeholder="Optional"
              />
            </span>
          </label>

          <label class="pedit__switch-row">
            <span class="pedit__switch-body">
              <span class="pedit__switch-title">On sale</span>
              <span class="pedit__switch-support"
                >Show this product on the register</span
              >
            </span>
            <van-switch v-model="form.onSale" size="22" />
          </label>
        </div>
      </section>

      <section class="pedit__section">
        <div class="pedit__section-head">
          <h2>Inventory details</h2>
        </div>
        <div class="pedit__fields">
          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded"
              >account_balance_wallet</span
            >
            <span class="m3-field__body">
              <span class="m3-field__label">Cost (MMK)</span>
              <input
                v-model="form.costFen"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">warning</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Safety stock</span>
              <input
                v-model="form.safetyStock"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>

          <label class="m3-field pedit__field">
            <span class="m3-field__icon material-symbols-rounded">straighten</span>
            <span class="m3-field__body">
              <span class="m3-field__label">Unit</span>
              <input
                v-model="form.unit"
                class="m3-field__input"
                type="text"
                placeholder="pc"
              />
            </span>
          </label>
        </div>
      </section>

      <div class="pedit__actions">
        <button
          type="button"
          class="m3-btn m3-btn--filled m3-btn--block"
          :disabled="saving"
          @click="onSave"
        >
          {{ saving ? 'Saving…' : 'Save product' }}
        </button>
        <button
          v-if="isEdit"
          type="button"
          class="m3-btn m3-btn--text-danger m3-btn--block pedit__delete"
          @click="onDelete"
        >
          Delete product
        </button>
      </div>
    </main>

    <ImageCropper v-model:show="showCropper" :file="cropperFile" @cropped="onCropped" />
  </div>
</template>

<style scoped>
.nav-action {
  color: var(--cobra-primary);
  font-size: 0.875rem;
}

.uploader {
  margin: 20px 16px 0;
}

.uploader__label {
  margin-bottom: 8px;
  color: var(--cobra-text-muted);
  font-size: 0.8125rem;
}

.uploader__hint {
  margin-top: 8px;
  color: var(--cobra-text-muted);
  font-size: 0.75rem;
}

.actions {
  margin: 24px 0 16px;
}
</style>

<style scoped>
.pedit {
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.pedit__appbar {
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

.pedit__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.pedit__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.pedit__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.pedit__main {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  padding: 8px 16px 24px;
}

.pedit__media {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 16px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.pedit__media-preview {
  flex: 0 0 auto;
  width: 96px;
  height: 96px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  overflow: hidden;
}

.pedit__media-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.pedit__media-icon {
  font-size: 34px;
}

.pedit__media-body {
  flex: 1;
  min-width: 0;
}

.pedit__media-title {
  font-size: 1rem;
  font-weight: 500;
}

.pedit__media-support {
  margin-top: 2px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.pedit__media-body :deep(.van-uploader) {
  margin-top: 8px;
}

.pedit__section {
  margin-top: 24px;
}

.pedit__section-head {
  margin: 0 4px 10px;
}

.pedit__section-head h2 {
  margin: 0;
  font-size: 1.125rem;
  font-weight: 500;
}

.pedit__fields {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.pedit__field {
  margin: 0;
  padding: 0 16px;
  min-height: 56px;
}

.pedit__field .m3-field__icon {
  color: var(--md-on-surface-variant);
}

.pedit__select {
  appearance: none;
  padding-right: 24px;
  cursor: pointer;
}

.pedit__select-arrow {
  flex: 0 0 auto;
  color: var(--md-on-surface-variant);
  font-size: 1.375rem;
  pointer-events: none;
}

.pedit__switch-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
  min-height: 64px;
  padding: 10px 16px;
  border: 1px solid var(--md-outline-variant);
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-lowest);
}

.pedit__switch-body {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.pedit__switch-title {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 500;
}

.pedit__switch-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.pedit__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 32px;
}

.pedit__delete {
  color: var(--md-error);
}

@media (min-width: 1024px) {
  .pedit__appbar {
    padding: 8px 24px;
  }

  .pedit__main {
    padding-top: 16px;
  }

  .pedit__fields {
    display: grid;
    grid-template-columns: 1fr 1fr;
  }

  .pedit__switch-row {
    grid-column: 1 / -1;
  }
}
</style>


