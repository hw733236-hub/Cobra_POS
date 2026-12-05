<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import type { CategoryDto } from '@/api/categories';
import {
  createCategory,
  listCategories,
  removeCategory,
  updateCategory,
} from '@/api/categories';
import { listProducts, type ProductDto } from '@/api/products';
import { useAuthStore } from '@/stores/auth';
import { formatMoney } from '@/utils/money';

const auth = useAuthStore();
const router = useRouter();

const isManager = computed(() => auth.role === 'manager');

const keyword = ref('');
const activeCategory = ref<number | null>(null);
const categories = ref<CategoryDto[]>([]);
const products = ref<ProductDto[]>([]);
const loading = ref(false);

// 分类管理浮层状态
const showCategoryManager = ref(false);
const editingCategoryId = ref<number | null>(null);
const categoryForm = ref<{ name: string; sort: string }>({ name: '', sort: '0' });
const categorySaving = ref(false);

async function loadCategories(): Promise<void> {
  try {
    categories.value = await listCategories();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Load failed');
  }
}

async function loadProducts(): Promise<void> {
  loading.value = true;
  try {
    const res = await listProducts({
      page: 1,
      pageSize: 100,
      categoryId: activeCategory.value ?? undefined,
      keyword: keyword.value.trim() || undefined,
    });
    products.value = res.items;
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
    void loadProducts();
  }, 350);
});

watch(activeCategory, () => {
  void loadProducts();
});

onMounted(() => {
  void loadCategories();
  void loadProducts();
});

function selectCategory(id: number | null): void {
  activeCategory.value = id;
}

function goDetail(id: number): void {
  void router.push(`/products/${id}`);
}

function goNew(): void {
  void router.push('/products/new');
}

function openCategoryManager(): void {
  resetCategoryForm();
  showCategoryManager.value = true;
}

function startEditCategory(category: CategoryDto): void {
  editingCategoryId.value = category.id;
  categoryForm.value = { name: category.name, sort: String(category.sort) };
}

function resetCategoryForm(): void {
  editingCategoryId.value = null;
  categoryForm.value = { name: '', sort: String(categories.value.length) };
}

async function saveCategory(): Promise<void> {
  const name = categoryForm.value.name.trim();
  if (!name) {
    showFailToast('Please enter a category name');
    return;
  }
  const sort = Number(categoryForm.value.sort) || 0;
  categorySaving.value = true;
  try {
    if (editingCategoryId.value !== null) {
      await updateCategory(editingCategoryId.value, { name, sort });
      showSuccessToast('Category updated');
    } else {
      await createCategory({ name, sort });
      showSuccessToast('Category created');
    }
    await loadCategories();
    resetCategoryForm();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Save failed');
  } finally {
    categorySaving.value = false;
  }
}

async function deleteCategory(category: CategoryDto): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Delete category',
      message: `Delete "${category.name}"?`,
      confirmButtonText: 'Delete',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  try {
    await removeCategory(category.id);
    showSuccessToast('Category deleted');
    if (activeCategory.value === category.id) {
      activeCategory.value = null;
    }
    await loadCategories();
  } catch (error) {
    showFailToast(error instanceof Error ? error.message : 'Delete failed');
  }
}
</script>

<template>
  <div class="page products page--tabbed page--narrow">
    <header class="products__appbar">
      <div class="products__appbar-title">
        <h1>Products</h1>
        <span>{{ products.length }} item(s)</span>
      </div>
      <button
        v-if="isManager"
        type="button"
        class="m3-icon-btn"
        aria-label="Add product"
        @click="goNew"
      >
        <span class="md-icon">add</span>
      </button>
    </header>

    <div class="products__search">
      <span class="md-icon products__search-icon">search</span>
      <input
        v-model="keyword"
        type="search"
        class="products__search-input"
        placeholder="Search name, barcode or product #"
        aria-label="Search products by name, barcode or product number"
      />
    </div>

    <div class="products__chips">
      <button
        type="button"
        class="m3-chip"
        :class="{ 'm3-chip--selected': activeCategory === null }"
        @click="selectCategory(null)"
      >
        All
      </button>
      <button
        v-for="category in categories"
        :key="category.id"
        type="button"
        class="m3-chip"
        :class="{ 'm3-chip--selected': activeCategory === category.id }"
        @click="selectCategory(category.id)"
      >
        {{ category.name }}
      </button>
      <button
        v-if="isManager"
        type="button"
        class="m3-chip products__manage-chip"
        @click="openCategoryManager"
      >
        <span class="md-icon md-icon--sm">tune</span>
        Manage
      </button>
    </div>

    <div v-if="products.length" class="products__list">
      <button
        v-for="product in products"
        :key="product.id"
        type="button"
        class="product"
        @click="goDetail(product.id)"
      >
        <span class="product__thumb">
          <img
            v-if="product.imageUrl"
            :src="product.imageUrl"
            :alt="product.name"
          />
          <span v-else class="md-icon">inventory_2</span>
        </span>
        <span class="product__body">
          <span class="product__name">{{ product.name }}</span>
          <span class="product__meta">
            #{{ product.id }} · {{ product.category?.name || 'Uncategorized' }}
            <span v-if="!product.onSale" class="product__off">Off sale</span>
          </span>
        </span>
        <span class="product__trailing">
          <span class="product__price">{{ formatMoney(product.priceFen) }}</span>
          <span
            class="product__stock"
            :class="{ 'product__stock--low': product.stock <= 0 }"
          >
            {{ product.stock }} in stock
          </span>
        </span>
        <span class="md-icon product__chevron">chevron_right</span>
      </button>
    </div>

    <div v-if="!loading && products.length === 0" class="products__empty">
      <span class="md-icon products__empty-icon">inventory_2</span>
      <h2>No products</h2>
      <p class="md-support">Add a product or clear the filters.</p>
    </div>

    <van-popup
      v-model:show="showCategoryManager"
      position="bottom"
      round
      :style="{ maxHeight: '80%' }">
      <div class="cat-mgr" v-sheet-drag="() => (showCategoryManager = false)">
        <span class="cat-mgr__handle" />
        <div class="cat-mgr__title">Manage categories</div>

        <div class="cat-mgr__list">
          <div
            v-for="category in categories"
            :key="category.id"
            class="cat-mgr__item"
          >
            <span class="cat-mgr__body">
              <span class="cat-mgr__name">{{ category.name }}</span>
              <span class="cat-mgr__sort">Sort #{{ category.sort }}</span>
            </span>
            <button
              type="button"
              class="m3-icon-btn cat-mgr__action"
              aria-label="Edit category"
              @click="startEditCategory(category)"
            >
              <span class="md-icon md-icon--sm">edit</span>
            </button>
            <button
              type="button"
              class="m3-icon-btn cat-mgr__action cat-mgr__action--danger"
              aria-label="Delete category"
              @click="deleteCategory(category)"
            >
              <span class="md-icon md-icon--sm">delete</span>
            </button>
          </div>
        </div>

        <div class="cat-mgr__form">
          <label class="m3-field cat-mgr__field">
            <span class="m3-field__body">
              <span class="m3-field__label">Category name</span>
              <input
                v-model="categoryForm.name"
                class="m3-field__input"
                type="text"
                placeholder="e.g. Coffee"
              />
            </span>
          </label>
          <label class="m3-field cat-mgr__field cat-mgr__field--sort">
            <span class="m3-field__body">
              <span class="m3-field__label">Sort</span>
              <input
                v-model="categoryForm.sort"
                class="m3-field__input"
                type="text"
                inputmode="numeric"
                placeholder="0"
              />
            </span>
          </label>
        </div>

        <div class="cat-mgr__actions">
          <button
            v-if="editingCategoryId !== null"
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="resetCategoryForm"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="categorySaving"
            @click="saveCategory"
          >
            {{
              categorySaving
                ? 'Saving…'
                : editingCategoryId !== null
                  ? 'Update'
                  : 'Add category'
            }}
          </button>
        </div>
      </div>
    </van-popup>

  </div>
</template>

<style scoped>
.chips {
  display: flex;
  gap: 8px;
  padding: 4px 16px 12px;
  overflow-x: auto;
}

.chip {
  flex: 0 0 auto;
  cursor: pointer;
}

.grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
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

.card__meta {
  margin-top: 2px;
  font-size: 0.75rem;
  color: var(--cobra-text-muted);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.card__price {
  margin-top: 6px;
  font-weight: 600;
  color: var(--cobra-primary);
}

.fab {
  position: fixed;
  right: 20px;
  bottom: calc(72px + var(--cobra-safe-bottom));
  z-index: 10;
}

.cat-mgr {
  padding: 16px 0 24px;
}

.cat-mgr__title {
  padding: 0 16px 12px;
  font-size: 1rem;
  font-weight: 600;
}

.cat-mgr__sort {
  margin-left: 8px;
  color: var(--cobra-text-muted);
  font-size: 0.75rem;
}

.cat-mgr__form {
  margin-top: 12px;
}

.cat-mgr__actions {
  display: flex;
  flex-direction: column;
  gap: 8px;
  padding: 12px 16px 0;
}
</style>

<style scoped>
.products {
  padding-bottom: calc(96px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.products__appbar {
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

.products__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.products__appbar-title h1 {
  margin: 0;
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.products__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1rem;
}

.products__search {
  display: flex;
  align-items: center;
  gap: 8px;
  height: 56px;
  margin: 4px 12px 8px;
  padding: 0 16px;
  border-radius: var(--md-shape-full);
  background: var(--md-surface-container-high);
}

.products__search-icon {
  color: var(--md-on-surface-variant);
  font-size: 22px;
}

.products__search-input {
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

.products__search-input::-webkit-search-cancel-button {
  appearance: none;
}

.products__chips {
  display: flex;
  gap: 8px;
  padding: 4px 12px 12px;
  overflow-x: auto;
  scrollbar-width: none;
}

.products__chips::-webkit-scrollbar {
  display: none;
}

.products__chips .m3-chip {
  flex: 0 0 auto;
  height: 36px;
  cursor: pointer;
}

.products__manage-chip {
  border-style: dashed;
}

.products__list {
  display: flex;
  flex-direction: column;
  gap: 12px;
  margin: 0 12px;
}

.product {
  display: flex;
  align-items: center;
  gap: 12px;
  width: 100%;
  min-height: 80px;
  padding: 12px 14px;
  border: 0;
  border-radius: 24px;
  background: var(--md-surface-container-low);
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
  transition: background-color var(--md-duration-short) var(--md-ease-standard);
}

.product:hover {
  background: var(--md-surface-container);
}

.product__thumb {
  flex: 0 0 auto;
  width: 56px;
  height: 56px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-md);
  background: var(--md-surface-container-high);
  color: var(--md-on-surface-variant);
  overflow: hidden;
}

.product__thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.product__thumb .md-icon {
  font-size: 28px;
}

.product__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.product__name {
  color: var(--md-on-surface);
  font-size: 1rem;
  line-height: 1.375rem;
  font-weight: 500;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.product__meta {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
  line-height: 1.0625rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.product__off {
  padding: 1px 6px;
  border-radius: var(--md-shape-xs);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.product__trailing {
  flex: 0 0 auto;
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 2px;
}

.product__price {
  color: var(--md-on-surface);
  font-size: 0.9375rem;
  font-weight: 600;
}

.product__stock {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.product__stock--low {
  color: var(--md-error);
  font-weight: 600;
}

.product__chevron {
  flex: 0 0 auto;
  color: var(--md-outline);
  font-size: 1.125rem;
}

.products__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 56px 24px;
  text-align: center;
}

.products__empty-icon {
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

.products__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.products__empty .md-support {
  margin: 0;
}

.cat-mgr {
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
}

.cat-mgr__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.cat-mgr__title {
  margin-bottom: 16px;
  padding: 0;
  font-size: 1.375rem;
  font-weight: 500;
}

.cat-mgr__list {
  max-height: 40vh;
  padding: 4px;
  border-radius: var(--md-shape-lg);
  background: var(--md-surface-container);
  overflow-y: auto;
}

.cat-mgr__item {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 8px 4px 8px 12px;
  border-radius: var(--md-shape-md);
}

.cat-mgr__item + .cat-mgr__item {
  border-top: 1px solid var(--md-outline-variant);
}

.cat-mgr__body {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: baseline;
  gap: 8px;
}

.cat-mgr__name {
  font-size: 0.9375rem;
  font-weight: 500;
}

.cat-mgr__sort {
  margin: 0;
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.cat-mgr__action {
  width: 36px;
  height: 36px;
  color: var(--md-on-surface-variant);
}

.cat-mgr__action--danger {
  color: var(--md-error);
}

.cat-mgr__form {
  display: flex;
  gap: 8px;
  margin-top: 16px;
}

.cat-mgr__field {
  flex: 1;
  min-width: 0;
  margin: 0;
  padding: 0 12px;
  min-height: 52px;
}

.cat-mgr__field--sort {
  flex: 0 0 96px;
}

.cat-mgr__actions {
  padding: 20px 0 0;
}

@media (min-width: 1024px) {
  .products {
    padding-bottom: 32px;
  }

  .products__appbar {
    padding: 8px 24px;
  }

  .products__search,
  .products__chips,
  .products__list {
    width: auto;
    margin-left: 24px;
    margin-right: 24px;
  }

  .products__chips {
    padding-left: 0;
    padding-right: 0;
  }

  /* 桌面端用收银台同款商品卡，网格铺满工作区 */
  .products__list {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
    gap: 16px;
    margin-bottom: 8px;
  }

  .product {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 0;
    min-height: 0;
    padding: 0;
    border-radius: var(--md-shape-lg);
    background: var(--md-surface-container-low);
    overflow: hidden;
    transition:
      background-color var(--md-duration-short) var(--md-ease-standard),
      box-shadow var(--md-duration-short) var(--md-ease-standard);
  }

  .product:hover {
    background: var(--md-surface-container-low);
    box-shadow: 0 1px 2px rgb(0 0 0 / 6%), 0 8px 20px rgb(0 0 0 / 8%);
  }

  .product__thumb {
    width: 100%;
    height: auto;
    aspect-ratio: 1 / 1;
    border-radius: 0;
    background: var(--md-surface-container-high);
  }

  .product__thumb .md-icon {
    font-size: 40px;
    opacity: 0.65;
  }

  .product__body {
    flex: 1 1 auto;
    gap: 4px;
    padding: 10px 12px 0;
  }

  .product__name {
    font-size: 0.875rem;
    line-height: 1.1875rem;
    min-height: 38px;
    white-space: normal;
    display: -webkit-box;
    -webkit-line-clamp: 2;
    -webkit-box-orient: vertical;
  }

  .product__meta {
    font-size: 0.75rem;
  }

  .product__trailing {
    flex-direction: row;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    padding: 8px 12px 12px;
  }

  .product__price {
    color: var(--md-primary);
    font-size: 0.875rem;
    font-variant-numeric: tabular-nums;
    white-space: nowrap;
  }

  .product__stock {
    font-size: 0.75rem;
    text-align: right;
  }

  .product__chevron {
    display: none;
  }
}
</style>

