<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { showConfirmDialog, showFailToast, showSuccessToast } from '@/utils/feedback';

import {
  createCategory,
  listCategories,
  removeCategory,
  updateCategory,
  type CategoryDto,
} from '@/api/categories';
import { useAuthStore } from '@/stores/auth';

const router = useRouter();
const auth = useAuthStore();

const categories = ref<CategoryDto[]>([]);
const loading = ref(false);
const saving = ref(false);
const showForm = ref(false);
const editingId = ref<number | null>(null);
const form = ref({ name: '', sort: '0', status: true });

const canManageCategories = computed(() => auth.can('categories'));
const activeCount = computed(
  () => categories.value.filter((category) => category.status).length,
);
const formTitle = computed(() =>
  editingId.value === null ? 'Add category' : 'Edit category',
);

onMounted(() => {
  if (canManageCategories.value) {
    void load();
  }
});

function goBack(): void {
  router.back();
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}

async function load(): Promise<void> {
  loading.value = true;
  try {
    categories.value = await listCategories();
  } catch (error) {
    showFailToast(errorMessage(error, 'Failed to load categories'));
  } finally {
    loading.value = false;
  }
}

function openCreate(): void {
  editingId.value = null;
  form.value = {
    name: '',
    sort: String(categories.value.length),
    status: true,
  };
  showForm.value = true;
}

function openEdit(category: CategoryDto): void {
  editingId.value = category.id;
  form.value = {
    name: category.name,
    sort: String(category.sort),
    status: category.status,
  };
  showForm.value = true;
}

async function save(): Promise<void> {
  const name = form.value.name.trim();
  if (!name) {
    showFailToast('Enter a category name');
    return;
  }
  const sort = Number(form.value.sort);
  const payload = {
    name,
    sort: Number.isFinite(sort) ? sort : 0,
    status: form.value.status,
  };
  saving.value = true;
  try {
    if (editingId.value !== null) {
      await updateCategory(editingId.value, payload);
      showSuccessToast('Category updated');
    } else {
      await createCategory(payload);
      showSuccessToast('Category created');
    }
    showForm.value = false;
    await load();
  } catch (error) {
    showFailToast(errorMessage(error, 'Failed to save category'));
  } finally {
    saving.value = false;
  }
}

async function onDelete(category: CategoryDto): Promise<void> {
  try {
    await showConfirmDialog({
      title: 'Delete category',
      message: `Delete "${category.name}"? Products using it must be moved first.`,
      confirmButtonText: 'Delete',
      className: 'app-dialog--danger',
    });
  } catch {
    return;
  }
  try {
    await removeCategory(category.id);
    showSuccessToast('Category deleted');
    await load();
  } catch (error) {
    showFailToast(errorMessage(error, 'Category is still in use'));
  }
}
</script>

<template>
  <div class="page categories page--narrow">
    <header class="categories__appbar">
      <button
        type="button"
        class="m3-icon-btn"
        aria-label="Back"
        @click="goBack"
      >
        <span class="md-icon">arrow_back</span>
      </button>
      <div class="categories__appbar-title">
        <h1>Categories</h1>
        <span>Product tabs in POS</span>
      </div>
      <button
        v-if="canManageCategories"
        type="button"
        class="m3-icon-btn"
        aria-label="Add category"
        @click="openCreate"
      >
        <span class="md-icon">add</span>
      </button>
    </header>

    <main v-if="canManageCategories" class="categories__main">
      <section class="categories__hero">
        <span class="categories__hero-label">Category database</span>
        <span class="categories__hero-value">{{ categories.length }}</span>
        <span class="categories__hero-meta">
          {{ activeCount }} active · saved in Cobra POS database
        </span>
      </section>

      <div v-if="loading" class="categories__loading">
        <p class="md-support">Loading categories…</p>
      </div>

      <div v-else-if="categories.length" class="categories__list">
        <article
          v-for="category in categories"
          :key="category.id"
          class="category-card"
        >
          <button
            type="button"
            class="category-card__main"
            @click="openEdit(category)"
          >
            <span class="category-card__icon md-icon">category</span>
            <span class="category-card__body">
              <span class="category-card__name-row">
                <span class="category-card__name">{{ category.name }}</span>
                <span
                  class="category-card__status"
                  :class="{
                    'category-card__status--off': !category.status,
                  }"
                >
                  {{ category.status ? 'Active' : 'Inactive' }}
                </span>
              </span>
              <span class="category-card__meta">
                Sort #{{ category.sort }} · tap to edit
              </span>
            </span>
          </button>
          <button
            type="button"
            class="category-card__delete m3-icon-btn"
            :aria-label="`Delete ${category.name}`"
            @click="onDelete(category)"
          >
            <span class="md-icon">delete</span>
          </button>
        </article>
      </div>

      <div v-else class="categories__empty">
        <span class="md-icon categories__empty-icon">category</span>
        <h2>No categories yet</h2>
        <p class="md-support">
          Add a category to create a tab on the POS product screen.
        </p>
        <button
          type="button"
          class="m3-btn m3-btn--filled"
          @click="openCreate"
        >
          <span class="md-icon md-icon--sm">add</span>
          Add category
        </button>
      </div>
    </main>

    <div v-else class="categories__denied">
      <span class="md-icon categories__denied-icon">lock</span>
      <h2>Categories access required</h2>
      <p class="md-support">
        Ask a manager to grant Categories permission to this account.
      </p>
    </div>

    <van-popup v-model:show="showForm" position="bottom" round>
      <div class="category-sheet" v-sheet-drag="() => (showForm = false)">
        <span class="category-sheet__handle" />
        <div class="category-sheet__title">{{ formTitle }}</div>
        <div class="category-sheet__subtitle">
          Categories appear as tabs on the POS screen.
        </div>

        <label class="m3-field category-sheet__field">
          <span class="m3-field__icon material-symbols-rounded">category</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Category name</span>
            <input
              v-model="form.name"
              class="m3-field__input"
              type="text"
              maxlength="40"
              placeholder="e.g. Coffee"
            />
          </span>
        </label>

        <label class="m3-field category-sheet__field">
          <span class="m3-field__icon material-symbols-rounded">sort</span>
          <span class="m3-field__body">
            <span class="m3-field__label">Sort order</span>
            <input
              v-model="form.sort"
              class="m3-field__input"
              type="text"
              inputmode="numeric"
              placeholder="0"
            />
          </span>
        </label>

        <div class="category-sheet__toggle">
          <span class="category-sheet__toggle-body">
            <span class="category-sheet__toggle-title">Active</span>
            <span class="category-sheet__toggle-support"
              >Show this tab on the POS screen</span
            >
          </span>
          <van-switch v-model="form.status" size="22" />
        </div>

        <div class="category-sheet__actions">
          <button
            type="button"
            class="m3-btn m3-btn--outlined m3-btn--block"
            @click="showForm = false"
          >
            Cancel
          </button>
          <button
            type="button"
            class="m3-btn m3-btn--filled m3-btn--block"
            :disabled="saving"
            @click="save"
          >
            {{ saving ? 'Saving…' : formTitle }}
          </button>
        </div>
      </div>
    </van-popup>
  </div>
</template>

<style scoped>
.categories {
  min-height: 100vh;
  min-height: 100dvh;
  padding-bottom: calc(32px + var(--cobra-safe-bottom));
  background: var(--md-surface);
}

.categories__appbar {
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

.categories__appbar-title {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}

.categories__appbar-title h1 {
  margin: 0;
  color: var(--md-on-surface);
  font-size: 1.375rem;
  line-height: 1.75rem;
  font-weight: 500;
}

.categories__appbar-title span {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.categories__main {
  width: 100%;
  max-width: 820px;
  margin: 0 auto;
  padding: 4px 16px 24px;
}

.categories__hero {
  display: flex;
  flex-direction: column;
  margin-top: 4px;
  padding: 18px 20px;
  border-radius: var(--md-shape-xl);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
}

.categories__hero-label {
  font-size: 0.75rem;
  font-weight: 600;
  letter-spacing: 0.5px;
  text-transform: uppercase;
  opacity: 0.75;
}

.categories__hero-value {
  margin-top: 2px;
  font-size: 2.125rem;
  line-height: 2.5rem;
  font-weight: 600;
}

.categories__hero-meta {
  margin-top: 2px;
  font-size: 0.75rem;
  opacity: 0.8;
}

.categories__loading {
  padding: 56px 0;
  text-align: center;
  color: var(--md-on-surface-variant);
}

.categories__loading .md-support {
  margin: 0;
}

.categories__list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  margin-top: 12px;
}

.category-card {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 6px;
  border-radius: var(--md-shape-xl);
  background: var(--md-surface-container-low);
}

.category-card__main {
  flex: 1;
  min-width: 0;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 8px 8px 8px 10px;
  border: 0;
  border-radius: var(--md-shape-lg);
  background: transparent;
  color: var(--md-on-surface);
  font-family: inherit;
  text-align: left;
  cursor: pointer;
}

.category-card__main:hover {
  background: var(--md-surface-container);
}

.category-card__icon {
  flex: 0 0 auto;
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: var(--md-shape-full);
  background: var(--md-secondary-container);
  color: var(--md-on-secondary-container);
  font-size: 22px;
}

.category-card__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.category-card__name-row {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
}

.category-card__name {
  min-width: 0;
  overflow: hidden;
  color: var(--md-on-surface);
  font-size: 1rem;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.category-card__status {
  flex: 0 0 auto;
  padding: 1px 8px;
  border-radius: var(--md-shape-full);
  background: var(--md-tertiary-container);
  color: var(--md-on-tertiary-container);
  font-size: 0.625rem;
  font-weight: 600;
  text-transform: uppercase;
}

.category-card__status--off {
  background: var(--md-surface-container-highest);
  color: var(--md-on-surface-variant);
}

.category-card__meta {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.category-card__delete {
  flex: 0 0 auto;
  width: 40px;
  height: 40px;
  color: var(--md-on-surface-variant);
}

.category-card__delete:hover {
  background: var(--md-error-container);
  color: var(--md-on-error-container);
}

.categories__empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 56px 24px;
  text-align: center;
}

.categories__empty-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 4px;
  border-radius: var(--md-shape-full);
  background: var(--md-primary-container);
  color: var(--md-on-primary-container);
  font-size: 40px;
}

.categories__empty h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.categories__empty .md-support {
  max-width: 300px;
  margin: 0;
}

.categories__empty .m3-btn {
  margin-top: 6px;
}

.categories__denied {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 6px;
  padding: 64px 24px;
  text-align: center;
}

.categories__denied-icon {
  width: 88px;
  height: 88px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 8px;
  border-radius: var(--md-shape-full);
  background: var(--md-error-container);
  color: var(--md-on-error-container);
  font-size: 38px;
}

.categories__denied h2 {
  margin: 0;
  font-size: 1.25rem;
  font-weight: 500;
}

.categories__denied .md-support {
  margin: 0;
}

.category-sheet {
  max-height: 88vh;
  padding: 0 20px calc(24px + var(--cobra-safe-bottom));
  overflow-y: auto;
}

.category-sheet__handle {
  display: block;
  width: 32px;
  height: 4px;
  margin: 8px auto 12px;
  border-radius: 4px;
  background: var(--md-outline);
  opacity: 0.5;
}

.category-sheet__title {
  font-size: 1.375rem;
  font-weight: 500;
}

.category-sheet__subtitle {
  margin: 2px 0 14px;
  color: var(--md-on-surface-variant);
  font-size: 0.8125rem;
}

.category-sheet__field {
  min-height: 56px;
  margin: 0 0 10px;
  padding: 0 16px;
}

.category-sheet__toggle {
  display: flex;
  align-items: center;
  gap: 12px;
  min-height: 56px;
  padding: 4px 8px 4px 16px;
  border-radius: 14px;
  background: var(--md-surface-container-low);
}

.category-sheet__toggle-body {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.category-sheet__toggle-title {
  font-size: 0.9375rem;
  font-weight: 500;
}

.category-sheet__toggle-support {
  color: var(--md-on-surface-variant);
  font-size: 0.75rem;
}

.category-sheet__actions {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-top: 18px;
}

@media (min-width: 1024px) {
  .categories__appbar {
    padding: 8px 24px;
  }

  .category-sheet {
    max-width: 560px;
    margin: 0 auto;
  }
}
</style>
