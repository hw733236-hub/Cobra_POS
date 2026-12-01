<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import {
  showConfirmDialog,
  showFailToast,
  showSuccessToast,
} from 'vant';

import type { CategoryDto } from '@/api/categories';
import {
  createCategory,
  listCategories,
  removeCategory,
  updateCategory,
} from '@/api/categories';
import { listProducts, type ProductDto } from '@/api/products';
import TabBar from '@/components/TabBar.vue';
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
    <van-nav-bar title="Products">
      <template v-if="isManager" #right>
        <span class="nav-action" @click="openCategoryManager">Categories</span>
      </template>
    </van-nav-bar>

    <van-search
      v-model="keyword"
      placeholder="Search name or barcode"
      shape="round"
    />

    <div class="chips">
      <van-tag
        round
        size="large"
        class="chip"
        :type="activeCategory === null ? 'primary' : 'default'"
        @click="selectCategory(null)"
      >
        All
      </van-tag>
      <van-tag
        v-for="category in categories"
        :key="category.id"
        round
        size="large"
        class="chip"
        :type="activeCategory === category.id ? 'primary' : 'default'"
        @click="selectCategory(category.id)"
      >
        {{ category.name }}
      </van-tag>
    </div>

    <div class="grid">
      <div
        v-for="product in products"
        :key="product.id"
        class="card"
        @click="goDetail(product.id)"
      >
        <div class="card__img">
          <img v-if="product.imageUrl" :src="product.imageUrl" :alt="product.name" />
          <span v-else class="card__noimg">No Image</span>
          <van-tag v-if="!product.onSale" type="danger" class="card__badge">
            Off
          </van-tag>
        </div>
        <div class="card__body">
          <div class="card__name">{{ product.name }}</div>
          <div class="card__meta">
            {{ product.category?.name || 'Uncategorized' }}
          </div>
          <div class="card__price">{{ formatMoney(product.priceFen) }}</div>
        </div>
      </div>
    </div>

    <van-empty
      v-if="!loading && products.length === 0"
      description="No products"
    />

    <van-button
      v-if="isManager"
      class="fab"
      type="primary"
      round
      icon="plus"
      @click="goNew"
    >
      New
    </van-button>

    <van-popup
      v-model:show="showCategoryManager"
      position="bottom"
      round
      :style="{ maxHeight: '80%' }"
    >
      <div class="cat-mgr">
        <div class="cat-mgr__title">Manage Categories</div>

        <van-cell-group inset>
          <van-cell v-for="category in categories" :key="category.id">
            <template #title>
              <span>{{ category.name }}</span>
              <span class="cat-mgr__sort">#{{ category.sort }}</span>
            </template>
            <template #value>
              <van-button size="mini" @click="startEditCategory(category)">
                Edit
              </van-button>
              <van-button
                size="mini"
                type="danger"
                @click="deleteCategory(category)"
              >
                Delete
              </van-button>
            </template>
          </van-cell>
        </van-cell-group>

        <van-cell-group inset class="cat-mgr__form">
          <van-field
            v-model="categoryForm.name"
            label="Name"
            placeholder="Category name"
          />
          <van-field
            v-model="categoryForm.sort"
            type="digit"
            label="Sort"
            placeholder="0"
          />
        </van-cell-group>

        <div class="cat-mgr__actions">
          <van-button
            v-if="editingCategoryId !== null"
            size="small"
            @click="resetCategoryForm"
          >
            Cancel
          </van-button>
          <van-button
            size="small"
            type="primary"
            :loading="categorySaving"
            @click="saveCategory"
          >
            {{ editingCategoryId !== null ? 'Update' : 'Add' }}
          </van-button>
        </div>
      </div>
    </van-popup>

    <TabBar />
  </div>
</template>

<style scoped>
.nav-action {
  color: var(--cobra-primary);
  font-size: 14px;
}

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

.card__meta {
  margin-top: 2px;
  font-size: 12px;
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
  font-size: 16px;
  font-weight: 600;
}

.cat-mgr__sort {
  margin-left: 8px;
  color: var(--cobra-text-muted);
  font-size: 12px;
}

.cat-mgr__form {
  margin-top: 12px;
}

.cat-mgr__actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
  padding: 12px 16px 0;
}
</style>
